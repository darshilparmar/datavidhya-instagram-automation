"use server";
import { revalidatePath } from "next/cache";
import { workerPost } from "@/lib/api";

export async function saveRule(mediaId, body) {
  await workerPost(`/api/rules/${mediaId}`, body);
  revalidatePath("/rules");
}

export async function refreshNow() {
  await workerPost("/api/refresh", {});
  revalidatePath("/rules");
  revalidatePath("/stats");
}
