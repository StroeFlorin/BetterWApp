import { TIKTOK_ORIGIN, tikTokSource } from "../src/tiktok-links";
import { createPlaybackToggle, resolveTikTokVideo } from "../src/tiktok-player";
import { fetchTikTokMetadata } from "../src/tiktok-post";

const id = "7123456789012345678";
const stream = "https://v16-webapp-prime.tiktok.com/video/tos/example/?expire=1234";
const short = "https://vm.tiktok.com/ZExample1/";

it("toggles playback from the center and follows changes made with native controls", () => {
  const video = document.createElement("video");
  const paused = vi.spyOn(video, "paused", "get").mockReturnValue(false);
  const pause = vi.spyOn(video, "pause").mockImplementation(() => {});
  const play = vi.spyOn(video, "play").mockResolvedValue();
  const button = createPlaybackToggle(video);
  expect(button.getAttribute("aria-label")).toBe("Pause video");
  button.click();
  expect(pause).toHaveBeenCalledOnce();
  expect(play).not.toHaveBeenCalled();

  paused.mockReturnValue(true);
  video.dispatchEvent(new Event("pause"));
  expect(button.getAttribute("aria-label")).toBe("Play video");
  button.click();
  expect(play).toHaveBeenCalledOnce();
  expect(pause).toHaveBeenCalledOnce();

  paused.mockReturnValue(false);
  video.dispatchEvent(new Event("play"));
  expect(button.getAttribute("aria-label")).toBe("Pause video");
  vi.spyOn(video, "ended", "get").mockReturnValue(true);
  video.dispatchEvent(new Event("ended"));
  expect(button.getAttribute("aria-label")).toBe("Play video");
  button.click();
  expect(play).toHaveBeenCalledTimes(2);
});

it.each([
  [`${short}?share=example#extra`, short],
  ["https://vt.tiktok.com/abcDE/", "https://vt.tiktok.com/abcDE/"],
  ["https://tiktok.com/t/abcDE?x=1", "https://www.tiktok.com/t/abcDE"],
  [`https://www.tiktok.com/@example/video/${id}?_t=tracking`, id],
  [`https://m.tiktok.com/v/${id}.html`, id],
  [`https://tiktok.com/share/video/${id}/`, id]
])("normalizes the TikTok link %s", (link, expected) => {
  expect(tikTokSource(link)).toBe(expected);
});

it.each([
  "https://www.tiktok.com/@someone",
  `https://www.tiktok.com/@someone/photo/${id}`,
  "https://vm.tiktok.com.example.com/abcd/",
  "https://unrelated.test/?link=" + short,
  "https://vm.tiktok.com:8000/abcd/",
  "https://user@vm.tiktok.com/abcd/",
  "https://vm.tiktok.com/abcd/extra",
  "javascript:alert(1)"
])("ignores unsupported links including %s", (link) => {
  expect(tikTokSource(link)).toBeNull();
});

function page(item: object, statusCode = 0): Response {
  const json = JSON.stringify({
    __DEFAULT_SCOPE__: { "webapp.video-detail": { statusCode, itemInfo: { itemStruct: item } } }
  });
  return new Response(`<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${json}</script>`);
}

const request = vi.fn<typeof fetch>();
beforeEach(() => {
  request.mockReset();
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("resolves a short link with TikTok, ignoring arbitrary embed HTML", async () => {
  request.mockResolvedValueOnce(Response.json({
    embed_product_id: id,
    embed_type: "video",
    html: "<iframe src='https://example.com'></iframe>"
  }));
  request.mockResolvedValueOnce(page({ id, video: { playAddr: stream } }));
  await expect(resolveTikTokVideo(short)).resolves.toBe(stream);
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    `${TIKTOK_ORIGIN}/oembed?url=${encodeURIComponent(short)}`,
    `${TIKTOK_ORIGIN}/@/video/${id}`
  ]);
  expect(request.mock.calls[0][1]?.credentials).toBe("omit");
});

it("fetches a fresh stream directly for video IDs", async () => {
  request.mockResolvedValueOnce(page({ id, video: { playAddr: stream } }));
  await expect(resolveTikTokVideo(id)).resolves.toBe(stream);
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0][0]).toBe(`${TIKTOK_ORIGIN}/@/video/${id}`);
  expect(request.mock.calls[0][1]?.credentials).toBe("same-origin");
});

it("gets the channel, caption and static cover without loading media or sending cookies", async () => {
  const cover = "https://p16-common-sign.tiktokcdn-eu.com/cover.jpg";
  request.mockResolvedValueOnce(Response.json({ embed_type: "video", embed_product_id: id }));
  request.mockResolvedValueOnce(page({
    id, author: { nickname: "  Example Channel ", uniqueId: "example" },
    desc: "A video\n  with a caption", video: { cover, playAddr: stream }
  }));
  request.mockResolvedValueOnce({
    ok: true, headers: new Headers({ "content-type": "image/jpeg" }),
    blob: async () => new Blob(["cover"], { type: "image/jpeg" })
  } as Response);
  await expect(fetchTikTokMetadata(short)).resolves.toEqual({
    id, channel: "Example Channel", title: "A video with a caption", cover: "data:image/jpeg;base64,Y292ZXI="
  });
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    `${TIKTOK_ORIGIN}/oembed?url=${encodeURIComponent(short)}`, `${TIKTOK_ORIGIN}/@/video/${id}`, cover
  ]);
  expect(request.mock.calls.every(([, options]) => options?.credentials === "omit")).toBe(true);
});

it("keeps the handle and caption when the original cover is unavailable", async () => {
  const originCover = "https://p16.tiktokcdn.com/example.jpg";
  request.mockResolvedValueOnce(page({
    id, author: { uniqueId: "creator" }, contents: [{ desc: "Caption" }],
    video: { cover: "https://tiktokcdn.com.example.com/image", originCover }
  }));
  request.mockRejectedValueOnce(new Error("Image unavailable"));
  await expect(fetchTikTokMetadata(id)).resolves.toEqual({
    id, channel: "@creator", title: "Caption", cover: null
  });
  expect(request.mock.calls.map(([url]) => url)).toEqual([`${TIKTOK_ORIGIN}/@/video/${id}`, originCover]);
});

it("does not fetch an arbitrary URL supplied to the frame", async () => {
  await expect(resolveTikTokVideo("https://example.com/abcde")).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it("rejects a non-video short link", async () => {
  request.mockResolvedValueOnce(Response.json({ embed_type: "photo", embed_product_id: id }));
  await expect(resolveTikTokVideo(short)).rejects.toThrow();
  expect(request).toHaveBeenCalledOnce();
});

it.each([
  new Response("Not found", { status: 404 }),
  new Response("Unavailable"),
  page({ id, video: { playAddr: stream } }, 10216),
  page({ id, privateItem: true, video: { playAddr: stream } }),
  page({ id: "9999999999999999999", video: { playAddr: stream } }),
  page({ id, video: { playAddr: "https://tiktok.com.example.com/video/test" } }),
  page({ id, video: { playAddr: "http://cdn.tiktok.com/video/test" } })
])("does not play unavailable or untrusted media %#", async (response) => {
  request.mockResolvedValueOnce(response);
  await expect(resolveTikTokVideo(id)).rejects.toThrow();
});
