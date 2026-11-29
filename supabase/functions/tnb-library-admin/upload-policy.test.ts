import { assertEquals } from "jsr:@std/assert";
import { COVER_TYPES, FILE_TYPES, createLibraryUploadPath, isAllowedLibraryUploadType, isValidLibraryUploadPath, isValidLibraryUploadSize, libraryUploadMaxBytes } from "./upload-policy.ts";
Deno.test("cover and content uploads accept only configured MIME types", () => {
  for (const type of COVER_TYPES) assertEquals(isAllowedLibraryUploadType("cover", type), true);
  for (const type of FILE_TYPES) assertEquals(isAllowedLibraryUploadType("file", type), true);
  assertEquals(isAllowedLibraryUploadType("cover", "application/pdf"), false);
  assertEquals(isAllowedLibraryUploadType("file", "image/png"), false);
  assertEquals(isAllowedLibraryUploadType("file", "application/x-msdownload"), false);
});
Deno.test("upload size limits are inclusive and reject invalid sizes", () => {
  assertEquals(libraryUploadMaxBytes("cover"), 5 * 1024 * 1024);
  assertEquals(libraryUploadMaxBytes("file"), 25 * 1024 * 1024);
  assertEquals(isValidLibraryUploadSize("cover", 5 * 1024 * 1024), true);
  assertEquals(isValidLibraryUploadSize("cover", 5 * 1024 * 1024 + 1), false);
  assertEquals(isValidLibraryUploadSize("file", 25 * 1024 * 1024), true);
  assertEquals(isValidLibraryUploadSize("file", 25 * 1024 * 1024 + 1), false);
  assertEquals(isValidLibraryUploadSize("file", 0), false);
  assertEquals(isValidLibraryUploadSize("file", -1), false);
});
Deno.test("upload paths derive extensions from the validated MIME type, not the client filename", () => {
  assertEquals(createLibraryUploadPath({ id: "item-1", target: "cover", type: "image/jpeg", name: "cover.EXE", uuid: "random" }), "covers/item-1/random.jpg");
  assertEquals(createLibraryUploadPath({ id: "item-1", target: "cover", type: "image/png", name: "cover.jpg", uuid: "random" }), "covers/item-1/random.png");
  assertEquals(createLibraryUploadPath({ id: "item-1", target: "file", type: "application/pdf", name: "book.EXE", uuid: "random" }), "originals/item-1/random.pdf");
  assertEquals(createLibraryUploadPath({ id: "item-1", target: "file", type: "audio/mpeg", name: "track.EXE", uuid: "random" }), "files/item-1/random.mp3");
  assertEquals(createLibraryUploadPath({ id: "item-1", target: "file", type: "audio/mp4", name: "track.mp4", uuid: "random" }), "files/item-1/random.m4a");
});
Deno.test("finalization requires the exact item folder, a single safe filename and MIME-matched extension", () => {
  assertEquals(isValidLibraryUploadPath({ path: "covers/item-1/random.jpg", id: "item-1", target: "cover", type: "image/jpeg" }), true);
  assertEquals(isValidLibraryUploadPath({ path: "originals/item-1/random.pdf", id: "item-1", target: "file", type: "application/pdf" }), true);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/random.mp3", id: "item-1", target: "file", type: "audio/mpeg" }), true);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-2/random.mp3", id: "item-1", target: "file", type: "audio/mpeg" }), false);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/../other.mp3", id: "item-1", target: "file", type: "audio/mpeg" }), false);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/nested/random.mp3", id: "item-1", target: "file", type: "audio/mpeg" }), false);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/random.exe", id: "item-1", target: "file", type: "audio/mpeg" }), false);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/random.pdf", id: "item-1", target: "file", type: "audio/mpeg" }), false);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/random.pdf", id: "item-1", target: "file", type: "application/pdf" }), false);
  assertEquals(isValidLibraryUploadPath({ path: "files/item-1/random.mp3", id: "item-1", target: "file", type: "application/x-msdownload" }), false);
});
