import {
  exportArchive,
  type Archive,
  type ExportOptions,
  type Format,
} from "./archive";
import { sealFile } from "../data/crypto";
self.onmessage = (
  message: MessageEvent<{
    format: Format;
    archive: Archive;
    options: ExportOptions;
    password: string;
  }>,
) => {
  const { format, archive, options, password } = message.data;
  void exportArchive(format, archive, options, (progress) =>
    self.postMessage({ progress }),
  )
    .then((blob) => (password ? sealFile(blob, password) : blob))
    .then((blob) => self.postMessage({ blob }))
    .catch(() => self.postMessage({ failed: true }));
};
