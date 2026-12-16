import type { FileType } from './file.types.js';

// Détecte le VRAI format d'un fichier en lisant ses premiers octets (« nombre magique »),
// sans croire l'extension ni le type annoncé par le navigateur (US-12, CDC §13).
export function detectFileType(content: Buffer): FileType | null {
  // JPEG : FF D8 FF
  if (startsWith(content, [0xff, 0xd8, 0xff])) return 'jpg';
  // PNG : 89 50 4E 47 0D 0A 1A 0A
  if (startsWith(content, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'png';
  // PDF : « %PDF- »
  if (startsWith(content, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';

  // docx et pptx sont des archives ZIP : 50 4B 03 04 (« PK »).
  // Leur contenu se distingue par le nom d'un fichier interne obligatoire.
  if (startsWith(content, [0x50, 0x4b, 0x03, 0x04])) {
    if (content.includes('word/document.xml')) return 'docx';
    if (content.includes('ppt/presentation.xml')) return 'pptx';
    return null; // un autre ZIP (xlsx, archive...) : refusé
  }

  // ppt (ancien format Office) : conteneur « CFB », D0 CF 11 E0 A1 B1 1A E1.
  // Word et Excel anciens utilisent le même conteneur : on cherche le flux PowerPoint,
  // dont le nom est écrit en UTF-16.
  if (startsWith(content, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    if (content.includes(Buffer.from('PowerPoint Document', 'utf16le')))
      return 'ppt';
    return null;
  }
  return null;
}

function startsWith(content: Buffer, signature: number[]): boolean {
  return (
    content.length >= signature.length &&
    signature.every((byte, index) => content[index] === byte)
  );
}
