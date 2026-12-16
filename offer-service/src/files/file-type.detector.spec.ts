import { describe, expect, it } from 'vitest';
import { detectFileType } from './file-type.detector.js';

const bytes = (...values: number[]) => Buffer.from(values);

describe('detectFileType', () => {
  it('reconnaît jpg, png et pdf par leurs premiers octets', () => {
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe('jpg');
    expect(
      detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)),
    ).toBe('png');
    expect(detectFileType(Buffer.from('%PDF-1.7\n...'))).toBe('pdf');
  });

  it('distingue docx et pptx à l’intérieur du ZIP', () => {
    const zip = (inner: string) =>
      Buffer.concat([
        bytes(0x50, 0x4b, 0x03, 0x04),
        Buffer.from(`....${inner}....`),
      ]);
    expect(detectFileType(zip('word/document.xml'))).toBe('docx');
    expect(detectFileType(zip('ppt/presentation.xml'))).toBe('pptx');
    expect(detectFileType(zip('xl/workbook.xml'))).toBeNull();
  });

  it('reconnaît un ppt, mais refuse un ancien .doc', () => {
    const cfb = bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
    expect(
      detectFileType(
        Buffer.concat([cfb, Buffer.from('PowerPoint Document', 'utf16le')]),
      ),
    ).toBe('ppt');
    expect(
      detectFileType(
        Buffer.concat([cfb, Buffer.from('WordDocument', 'utf16le')]),
      ),
    ).toBeNull();
  });

  it('refuse un exécutable renommé en .pdf, et un fichier vide', () => {
    expect(detectFileType(bytes(0x4d, 0x5a, 0x90, 0x00))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });
});
