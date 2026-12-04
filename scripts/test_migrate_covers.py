import contextlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import migrate_covers
from migrate_covers import (
    FileRecord,
    MigrationError,
    build_plan,
    hash_file,
    publish_staged_file,
)


class MigrationPlanTests(unittest.TestCase):
    def test_plans_missing_files_and_skips_identical_files(self):
        identical = FileRecord(size=4, sha256="a" * 64)
        source = {
            "already.jpg": identical,
            "new.jpg": FileRecord(size=5, sha256="b" * 64),
        }
        destination = {"already.jpg": identical}

        plan = build_plan(source, destination)

        self.assertEqual(plan.copy, ("new.jpg",))
        self.assertEqual(plan.skip, ("already.jpg",))
        self.assertEqual(plan.collisions, ())
        self.assertEqual(plan.extras, ())

    def test_reports_conflicts_and_destination_extras(self):
        source = {"same.jpg": FileRecord(size=3, sha256="a" * 64)}
        destination = {
            "same.jpg": FileRecord(size=3, sha256="b" * 64),
            "extra.jpg": FileRecord(size=1, sha256="c" * 64),
        }

        plan = build_plan(source, destination)

        self.assertEqual(plan.collisions, ("same.jpg",))
        self.assertEqual(plan.extras, ("extra.jpg",))
        self.assertTrue(plan.has_problems)

    def test_publish_never_overwrites_an_existing_file(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            staged = root / "staged.jpg"
            destination = root / "destination.jpg"
            staged.write_bytes(b"new")
            destination.write_bytes(b"old")

            with self.assertRaises(MigrationError):
                publish_staged_file(staged, destination, hash_file(staged))

            self.assertEqual(destination.read_bytes(), b"old")

    def test_publish_skips_an_identical_file_created_concurrently(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            staged = root / "staged.jpg"
            destination = root / "destination.jpg"
            staged.write_bytes(b"same")
            destination.write_bytes(b"same")

            copied = publish_staged_file(staged, destination, hash_file(staged))

            self.assertFalse(copied)
            self.assertEqual(destination.read_bytes(), b"same")
            self.assertTrue(staged.exists())


class MigrationFlowTests(unittest.TestCase):
    def setUp(self):
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary_directory.name)
        self.source = self.root / "container-covers"
        self.source.mkdir()
        self.destination = self.root / "covers"
        self.source_files = {
            migrate_covers.REQUIRED_COVER: b"required cover",
            "new-cover.jpg": b"another cover",
            ".gitkeep": b"",
        }
        for name, contents in self.source_files.items():
            (self.source / name).write_bytes(contents)

    def tearDown(self):
        self.temporary_directory.cleanup()

    def fake_docker(self, arguments):
        if arguments[1] == "exec":
            entries = []
            for file_path in sorted(self.source.iterdir()):
                record = hash_file(file_path)
                entries.append(
                    {
                        "name": file_path.name,
                        "size": record.size,
                        "sha256": record.sha256,
                    }
                )
            return json.dumps({"entries": entries, "anomalies": []})

        if arguments[1] == "cp":
            file_name = Path(arguments[2].split(":", maxsplit=1)[1]).name
            shutil.copyfile(self.source / file_name, Path(arguments[3]))
            return ""

        self.fail(f"Unexpected command: {arguments}")

    def test_dry_run_does_not_create_destination_or_copy_files(self):
        with (
            patch.object(migrate_covers, "DESTINATION_DIRECTORY", self.destination),
            patch.object(migrate_covers, "run_command", side_effect=self.fake_docker) as run,
            contextlib.redirect_stdout(io.StringIO()),
        ):
            result = migrate_covers.migrate(apply=False)

        self.assertEqual(result, 0)
        self.assertFalse(self.destination.exists())
        self.assertFalse(any(call.args[0][1] == "cp" for call in run.call_args_list))

    def test_apply_copies_files_verifies_them_and_preserves_source(self):
        with (
            patch.object(migrate_covers, "DESTINATION_DIRECTORY", self.destination),
            patch.object(migrate_covers, "run_command", side_effect=self.fake_docker),
            contextlib.redirect_stdout(io.StringIO()) as output,
        ):
            result = migrate_covers.migrate(apply=True)

        self.assertEqual(result, 0)
        self.assertIn("MIGRAZIONE COMPLETATA", output.getvalue())
        self.assertEqual(
            {path.name: path.read_bytes() for path in self.destination.iterdir()},
            self.source_files,
        )
        self.assertEqual(
            {path.name: path.read_bytes() for path in self.source.iterdir()},
            self.source_files,
        )

    def test_apply_aborts_on_collision_without_overwriting(self):
        self.destination.mkdir()
        collision_path = self.destination / migrate_covers.REQUIRED_COVER
        collision_path.write_bytes(b"different existing data")

        with (
            patch.object(migrate_covers, "DESTINATION_DIRECTORY", self.destination),
            patch.object(migrate_covers, "run_command", side_effect=self.fake_docker) as run,
            contextlib.redirect_stdout(io.StringIO()),
            self.assertRaises(MigrationError),
        ):
            migrate_covers.migrate(apply=True)

        self.assertEqual(collision_path.read_bytes(), b"different existing data")
        self.assertFalse(any(call.args[0][1] == "cp" for call in run.call_args_list))


if __name__ == "__main__":
    unittest.main()
