import { redirect } from "next/navigation";

export default function AuctionListPage() {
  redirect("/admin/core-engine/matches/list?category=non-match");
}
