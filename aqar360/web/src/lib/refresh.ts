import { revalidatePath, revalidateTag } from "next/cache";

/** Public pages read through a 5-minute cache; any change to a listing refreshes them at once. */
export function refreshWebsite() {
  revalidateTag("aqar-content");
  revalidatePath("/admin/listings");
}
