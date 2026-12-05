"use server";
import { revalidatePath } from "next/cache";
import { workerPost } from "@/lib/api";

// Errors are returned, not thrown: Next hides thrown messages in production.
const clean = (e) => {
  const m = String(e.message).match(/"error":"([^"]+)"/);
  return { error: m ? m[1] : e.message };
};

export async function createPost(data) {
  try {
    const res = await workerPost("/api/posts", data);
    revalidatePath("/schedule");
    return res;
  } catch (e) { return clean(e); }
}

export async function postAction(id, action, body = {}) {
  try {
    await workerPost(`/api/posts/${id}/${action}`, body);
    revalidatePath("/schedule");
    return { ok: true };
  } catch (e) { return clean(e); }
}

export async function createTest(data) {
  try {
    const res = await workerPost("/api/tests", data);
    revalidatePath("/schedule");
    return res;
  } catch (e) { return clean(e); }
}

export async function testAction(id, action, body = {}) {
  try {
    const r = await workerPost(`/api/tests/${id}/${action}`, body);
    revalidatePath("/schedule");
    return r;
  } catch (e) { return clean(e); }
}

export async function createFeedPost(data) {
  try {
    const res = await workerPost("/api/feed", data);
    revalidatePath("/schedule");
    return res;
  } catch (e) { return clean(e); }
}

export async function feedAction(id, action, body = {}) {
  try {
    await workerPost(`/api/feed/${id}/${action}`, body);
    revalidatePath("/schedule");
    return { ok: true };
  } catch (e) { return clean(e); }
}
