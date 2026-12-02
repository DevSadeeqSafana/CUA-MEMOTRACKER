import path from 'path';
import { Font } from '@react-pdf/renderer';

// Same typefaces as the web app: Source Serif 4 for display text, Inter for body.
// Full static TTFs live in public/fonts/pdf (the web woff2 subsets lack glyphs such as ₦).
const FONT_DIR = path.join(process.cwd(), 'public', 'fonts', 'pdf');
const font = (file: string) => path.join(FONT_DIR, file);

Font.register({
    family: 'Inter',
    fonts: [
        { src: font('Inter-Regular.ttf'), fontWeight: 400 },
        { src: font('Inter-SemiBold.ttf'), fontWeight: 600 },
        { src: font('Inter-Bold.ttf'), fontWeight: 700 },
        // Only one italic cut is bundled; bold-italic text falls back to it
        { src: font('Inter-Italic.ttf'), fontWeight: 400, fontStyle: 'italic' },
        { src: font('Inter-Italic.ttf'), fontWeight: 600, fontStyle: 'italic' },
        { src: font('Inter-Italic.ttf'), fontWeight: 700, fontStyle: 'italic' },
    ],
});
Font.register({
    family: 'Source Serif 4',
    fonts: [
        { src: font('SourceSerif4-Regular.ttf'), fontWeight: 400 },
        { src: font('SourceSerif4-SemiBold.ttf'), fontWeight: 600 },
        { src: font('SourceSerif4-SemiBold.ttf'), fontWeight: 700 },
    ],
});
// Keep long words (URLs, reference numbers) intact instead of hyphenating them
Font.registerHyphenationCallback(word => [word]);
