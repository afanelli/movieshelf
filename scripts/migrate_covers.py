#!/usr/bin/env python3
"""Safely copy and verify cover files from the live web container to the Pi host."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence


CONTAINER = "movieshelf-web"
SOURCE_DIRECTORY = "/app/web/public/covers"
DESTINATION_DIRECTORY = Path("/home/kuco/movieshelf/covers")
REQUIRED_COVER = "b08c0f7c-9db2-401b-b09e-7d2ec62c4efe.jpg"
SAFE_FILENAME = re.compile(r"[A-Za-z0-9._-]{1,255}\Z")
SHA256 = re.compile(r"[a-f0-9]{64}\Z")

NODE_MANIFEST_SCRIPT = r"""
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = "/app/web/public/covers";
const entries = [];
const anomalies = [];

for (const name of fs.readdirSync(root).sort()) {
  const filePath = path.join(root, name);
  const info = fs.lstatSync(filePath);
  if (!info.isFile() || info.isSymbolicLink()) {
    anomalies.push(name);
    continue;
  }
  const sha256 = crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
  entries.push({ name, size: info.size, sha256 });
}

process.stdout.write(JSON.stringify({ entries, anomalies }));
"""


@dataclass(frozen=True)
class FileRecord:
    size: int
    sha256: str


@dataclass(frozen=True)
class MigrationPlan:
    copy: tuple[str, ...]
    skip: tuple[str, ...]
    collisions: tuple[str, ...]
    extras: tuple[str, ...]

    @property
    def has_problems(self) -> bool:
        return bool(self.collisions or self.extras)


class MigrationError(Exception):
    pass


def valid_filename(name: str) -> bool:
    return name not in {".", ".."} and SAFE_FILENAME.fullmatch(name) is not None


def hash_file(file_path: Path) -> FileRecord:
    digest = hashlib.sha256()
    size = 0
    with file_path.open("rb") as cover:
        for chunk in iter(lambda: cover.read(1024 * 1024), b""):
            size += len(chunk)
            digest.update(chunk)
    return FileRecord(size=size, sha256=digest.hexdigest())


def run_command(arguments: Sequence[str]) -> str:
    try:
        result = subprocess.run(
            arguments,
            check=False,
            capture_output=True,
            text=True,
        )
    except FileNotFoundError as error:
        raise MigrationError(f"Comando richiesto non trovato: {arguments[0]}") from error

    if result.returncode != 0:
        detail = result.stderr.strip() or result.stdout.strip()
        raise MigrationError(
            f"Comando fallito ({result.returncode}): {' '.join(arguments)}"
            + (f"\n{detail}" if detail else "")
        )
    return result.stdout


def source_manifest() -> dict[str, FileRecord]:
    output = run_command(
        ["docker", "exec", CONTAINER, "node", "-e", NODE_MANIFEST_SCRIPT]
    )
    try:
        result = json.loads(output)
    except json.JSONDecodeError as error:
        raise MigrationError("Il container ha restituito un manifest sorgente non valido.") from error

    anomalies = result.get("anomalies")
    if not isinstance(anomalies, list) or anomalies:
        names = ", ".join(str(name) for name in anomalies or [])
        raise MigrationError(f"La sorgente contiene elementi non regolari: {names}")

    entries = result.get("entries")
    if not isinstance(entries, list):
        raise MigrationError("Il manifest sorgente non contiene una lista di file.")

    manifest: dict[str, FileRecord] = {}
    for entry in entries:
        if not isinstance(entry, dict):
            raise MigrationError("Il manifest sorgente contiene una voce non valida.")
        name = entry.get("name")
        size = entry.get("size")
        checksum = entry.get("sha256")
        if (
            not isinstance(name, str)
            or not valid_filename(name)
            or not isinstance(size, int)
            or size < 0
            or not isinstance(checksum, str)
            or SHA256.fullmatch(checksum) is None
            or name in manifest
        ):
            raise MigrationError(f"Voce non valida nel manifest sorgente: {entry!r}")
        manifest[name] = FileRecord(size=size, sha256=checksum)
    return dict(sorted(manifest.items()))


def destination_manifest(directory: Path) -> dict[str, FileRecord]:
    if directory.is_symlink():
        raise MigrationError(f"La destinazione non può essere un link simbolico: {directory}")
    if not directory.exists():
        return {}
    if not directory.is_dir():
        raise MigrationError(f"La destinazione esiste ma non è una directory: {directory}")

    manifest: dict[str, FileRecord] = {}
    with os.scandir(directory) as entries:
        for entry in sorted(entries, key=lambda item: item.name):
            if not valid_filename(entry.name):
                raise MigrationError(f"Nome file non supportato nella destinazione: {entry.name!r}")
            if entry.is_symlink() or not entry.is_file(follow_symlinks=False):
                raise MigrationError(
                    f"La destinazione contiene un elemento non regolare: {entry.name}"
                )
            manifest[entry.name] = hash_file(Path(entry.path))
    return manifest


def build_plan(
    source: dict[str, FileRecord], destination: dict[str, FileRecord]
) -> MigrationPlan:
    source_names = set(source)
    destination_names = set(destination)
    shared_names = source_names & destination_names
    return MigrationPlan(
        copy=tuple(sorted(source_names - destination_names)),
        skip=tuple(sorted(name for name in shared_names if source[name] == destination[name])),
        collisions=tuple(
            sorted(name for name in shared_names if source[name] != destination[name])
        ),
        extras=tuple(sorted(destination_names - source_names)),
    )


def print_manifest(label: str, manifest: dict[str, FileRecord]) -> None:
    total_bytes = sum(record.size for record in manifest.values())
    print(f"\n{label}: {len(manifest)} file, {total_bytes} byte")
    for name, record in sorted(manifest.items()):
        print(f"{name}\t{record.size}\t{record.sha256}")


def print_plan(plan: MigrationPlan) -> None:
    print("\nPiano:")
    for name in plan.copy:
        print(f"COPIA   {name}")
    for name in plan.skip:
        print(f"SALTA   {name} (già presente e identico)")
    for name in plan.collisions:
        print(f"CONFLITTO {name} (stesso nome, contenuto diverso)")
    for name in plan.extras:
        print(f"EXTRA   {name} (presente solo nella destinazione)")
    if not (plan.copy or plan.skip or plan.collisions or plan.extras):
        print("Nessun file presente.")


def print_required_cover_status(
    source: dict[str, FileRecord], destination: dict[str, FileRecord]
) -> bool:
    source_record = source.get(REQUIRED_COVER)
    destination_record = destination.get(REQUIRED_COVER)
    if source_record is None:
        print(f"ERRORE: copertina richiesta assente nella sorgente: {REQUIRED_COVER}")
        return False
    if destination_record is None:
        print(f"DA COPIARE: copertina richiesta presente solo nella sorgente: {REQUIRED_COVER}")
        return True
    if source_record != destination_record:
        print(f"CONFLITTO: checksum diverso per la copertina richiesta: {REQUIRED_COVER}")
        return False
    print(f"VERIFICATA: copertina richiesta identica in sorgente e destinazione: {REQUIRED_COVER}")
    return True


def validate_final_manifests(
    source: dict[str, FileRecord], destination: dict[str, FileRecord]
) -> None:
    plan = build_plan(source, destination)
    if plan.copy or plan.collisions or plan.extras:
        print_plan(plan)
        raise MigrationError(
            "Verifica finale fallita: i manifest di sorgente e destinazione non coincidono."
        )

    source_record = source.get(REQUIRED_COVER)
    destination_record = destination.get(REQUIRED_COVER)
    if source_record is None or destination_record is None or source_record != destination_record:
        raise MigrationError(
            f"Verifica finale fallita per la copertina richiesta: {REQUIRED_COVER}"
        )


def publish_staged_file(staged_file: Path, destination_file: Path, expected: FileRecord) -> bool:
    try:
        os.link(staged_file, destination_file)
    except FileExistsError:
        if destination_file.is_symlink() or not destination_file.is_file():
            raise MigrationError(
                f"Destinazione cambiata durante la copia: {destination_file.name}"
            )
        if hash_file(destination_file) == expected:
            return False
        raise MigrationError(
            f"Collisione rilevata durante la copia: {destination_file.name}"
        )

    staged_file.unlink()
    return True


def migrate(apply: bool) -> int:
    if not DESTINATION_DIRECTORY.parent.is_dir():
        raise MigrationError(
            f"La directory padre della destinazione non esiste: "
            f"{DESTINATION_DIRECTORY.parent}"
        )

    source_before = source_manifest()
    destination_before = destination_manifest(DESTINATION_DIRECTORY)
    plan = build_plan(source_before, destination_before)

    print_manifest("Manifest sorgente", source_before)
    print_manifest("Manifest destinazione", destination_before)
    print_plan(plan)
    required_ok = print_required_cover_status(source_before, destination_before)

    if REQUIRED_COVER not in source_before:
        raise MigrationError(f"La copertina obbligatoria manca nella sorgente: {REQUIRED_COVER}")
    if plan.has_problems:
        raise MigrationError(
            "Preflight fallito: risolvere collisioni o file extra senza sovrascrivere o cancellare."
        )
    if not required_ok:
        raise MigrationError("Preflight fallito sulla copertina obbligatoria.")

    if not apply:
        print(
            "\nDRY-RUN: nessuna modifica eseguita. "
            f"{len(plan.copy)} file verrebbero copiati; migrazione non completata."
        )
        return 0

    staging_directory: Path | None = None
    copied = 0
    try:
        if plan.copy:
            staging_directory = Path(
                tempfile.mkdtemp(
                    prefix=".covers-migration-",
                    dir=DESTINATION_DIRECTORY.parent,
                )
            )
            for name in plan.copy:
                staged_file = staging_directory / name
                run_command(
                    [
                        "docker",
                        "cp",
                        f"{CONTAINER}:{SOURCE_DIRECTORY}/{name}",
                        str(staged_file),
                    ]
                )

            staged_manifest = destination_manifest(staging_directory)
            expected_staged = {name: source_before[name] for name in plan.copy}
            if staged_manifest != expected_staged:
                raise MigrationError(
                    "La verifica dei file copiati nell'area temporanea non coincide con la sorgente."
                )

            source_after_staging = source_manifest()
            if source_after_staging != source_before:
                raise MigrationError(
                    "La sorgente è cambiata durante la copia. "
                    "Nessun file è stato pubblicato; ripetere in una finestra senza upload."
                )

            destination_before_publish = destination_manifest(DESTINATION_DIRECTORY)
            if destination_before_publish != destination_before:
                raise MigrationError(
                    "La destinazione è cambiata durante la preparazione. Nessun file è stato pubblicato."
                )

            if not DESTINATION_DIRECTORY.exists():
                DESTINATION_DIRECTORY.mkdir()
            if destination_manifest(DESTINATION_DIRECTORY) != destination_before:
                raise MigrationError(
                    "La destinazione è cambiata prima della copia finale. Nessun file è stato pubblicato."
                )

            for name in plan.copy:
                copied += publish_staged_file(
                    staging_directory / name,
                    DESTINATION_DIRECTORY / name,
                    source_before[name],
                )

        source_after = source_manifest()
        destination_after = destination_manifest(DESTINATION_DIRECTORY)
        print_manifest("Manifest sorgente finale", source_after)
        print_manifest("Manifest destinazione finale", destination_after)
        validate_final_manifests(source_after, destination_after)
        print(
            "\nMIGRAZIONE COMPLETATA: "
            f"{len(source_after)} file identici, {sum(item.size for item in source_after.values())} byte; "
            f"{copied} file copiati e {len(plan.skip)} file saltati."
        )
        return 0
    finally:
        if staging_directory is not None:
            shutil.rmtree(staging_directory)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Copia e verifica le copertine da movieshelf-web senza sovrascrivere "
            "o cancellare file."
        )
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--dry-run",
        action="store_true",
        help="Mostra manifest e piano senza creare o modificare file (modalità predefinita).",
    )
    mode.add_argument(
        "--apply",
        action="store_true",
        help="Copia i file mancanti e verifica nuovamente tutti i manifest.",
    )
    args = parser.parse_args()

    try:
        return migrate(apply=args.apply)
    except (MigrationError, OSError) as error:
        print(f"\nERRORE: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
