import { prisma } from "@/lib/prisma";
import WishlistManager from "../components/WishlistManager";

export const dynamic = "force-dynamic";

export default async function WishlistPage() {
  const items = await prisma.wishlistItem.findMany({ orderBy: [{ status: "asc" }, { title: "asc" }] });
  return <WishlistManager items={items.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() }))} />;
}
