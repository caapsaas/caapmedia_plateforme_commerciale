import { BadRequestException } from '@nestjs/common';
import { promises as fs } from 'fs';
import { extname } from 'path';

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

const startsWith = (content: Buffer, signature: Buffer) =>
  content.subarray(0, signature.length).equals(signature);
const isOle = (content: Buffer) => startsWith(content, OLE);
const isOffice = (content: Buffer, entry: string) =>
  startsWith(content, ZIP) && content.includes(entry);

const CONTENT_CHECKS: Record<string, (content: Buffer) => boolean> = {
  '.pdf': (content) => startsWith(content, Buffer.from('%PDF-')),
  '.doc': isOle,
  '.xls': isOle,
  '.docx': (content) => isOffice(content, 'word/document.xml'),
  '.xlsx': (content) => isOffice(content, 'xl/workbook.xml'),
  '.png': (content) => startsWith(content, PNG),
  '.jpg': (content) => startsWith(content, JPEG),
  '.txt': (content) => content.length > 0 && !content.includes(0),
};

export const hasExpectedContent = (
  filename: string,
  content: Buffer,
): boolean =>
  CONTENT_CHECKS[extname(filename).toLowerCase()]?.(content) ?? false;

/** Multer a déjà écrit le fichier : on le retire si la demande échoue. */
export async function withDocumentFile<T>(
  file: Express.Multer.File | undefined,
  action: () => Promise<T>,
): Promise<T> {
  if (!file) return action();
  try {
    if (!hasExpectedContent(file.originalname, await fs.readFile(file.path))) {
      throw new BadRequestException(
        'Le contenu du fichier ne correspond pas à son format.',
      );
    }
    return await action();
  } catch (error) {
    await fs.rm(file.path, { force: true });
    throw error;
  }
}
