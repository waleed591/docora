import { postJson, uploadFile, type JobInfo, type UploadedFile } from "@/lib/api";
import type { Asset } from "@/lib/editor/assets";
import type { ExportObject } from "@/lib/editor/objects";
import { NO_STAMPS, toStampRequest, type Stamps } from "@/lib/editor/stamps";

export function startEdit(
  fileId: string,
  objects: ExportObject[],
  stamps: Stamps = NO_STAMPS,
  password: string | null = null,
): Promise<JobInfo> {
  return postJson("/api/tools/edit-pdf", {
    file_id: fileId,
    objects,
    ...toStampRequest(stamps),
    ...(password ? { password } : {}),
  });
}

/** Sends an image the editor holds in the browser to the server, through the normal checked upload. */
export function uploadAsset(asset: Asset): Promise<UploadedFile> {
  const type = asset.blob.type || "image/png";
  const extension = type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
  const name = /\.(png|jpe?g|webp)$/i.test(asset.name) ? asset.name : `${asset.name}.${extension}`;
  return uploadFile(new File([asset.blob], name, { type }), () => {}, new AbortController().signal);
}