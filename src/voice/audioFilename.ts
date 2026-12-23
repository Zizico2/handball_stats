const extensions = new Map([
  ["audio/webm", "webm"],
  // Some multipart parsers infer the WebM container type from the filename.
  ["video/webm", "webm"],
  ["audio/mp4", "m4a"],
  ["audio/m4a", "m4a"],
  ["audio/x-m4a", "m4a"],
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/ogg", "ogg"],
  ["audio/flac", "flac"],
  ["audio/x-flac", "flac"],
]);

export function audioFilenameForMime(mimeType: string): string | null {
  const extension = extensions.get(mimeType.split(";")[0].trim().toLowerCase());
  return extension ? `utterance.${extension}` : null;
}
