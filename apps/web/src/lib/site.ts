
import {
  ArrowUpDown, CalendarDays, LayoutGrid, Layers, PenLine, Crop, Droplets, Eraser, FileImage, FileOutput,
  FileSearch, FileSpreadsheet, FileText, FileX, GitCompare, Hash,
  Image as ImageIcon, Info, Languages, Lock, Maximize2, Merge, MessageSquare,
  Minimize2, Presentation, Receipt, RefreshCw, RotateCw, ScanText, Scissors,
  ScrollText, Sparkles, Table, Unlock, Wrench,
  type LucideIcon,
} from "lucide-react";

export const SITE = {
  name: "Docora", // temporary brand name: change here
  year: 2026,
  tagline: "Every document task, finished in seconds.",
  description:
    "Merge, split, compress, convert and protect your PDFs and images in seconds, with OCR and AI tools on the way.",
  maxUploadMb: 25,
};

export type ToolCategory = "PDF tools" | "Convert" | "Image tools" | "OCR" | "AI tools";
export type ToolStatus = "live" | "soon";

export interface Tool {
  slug: string;
  name: string;
  description: string;
  icon: LucideIcon;
  category: ToolCategory;
  status: ToolStatus; // flip to "live" only when the tool really works end to end
  popular?: boolean;
}

const t = (
  slug: string,
  name: string,
  description: string,
  icon: LucideIcon,
  category: ToolCategory,
  popular = false,
): Tool => ({ slug, name, description, icon, category, popular, status: "soon" });

const ALL_TOOLS: Tool[] = [
  // PDF tools
  t("merge-pdf", "Merge PDF", "Combine several PDFs into one file.", Merge, "PDF tools", true),
  t("split-pdf", "Split PDF", "Separate a PDF into pages or ranges.", Scissors, "PDF tools", true),
  t("compress-pdf", "Compress PDF", "Reduce file size while keeping quality.", Minimize2, "PDF tools", true),
  t("rotate-pdf", "Rotate PDF", "Rotate selected or all pages.", RotateCw, "PDF tools"),
  t("delete-pages", "Delete pages", "Remove pages you don't need.", FileX, "PDF tools"),
  t("extract-pages", "Extract pages", "Pull specific pages into a new PDF.", FileOutput, "PDF tools"),
  t("reorder-pages", "Reorder pages", "Drag pages into a new order.", ArrowUpDown, "PDF tools"),
  t(
    "organize-pages",
    "Organize pages",
    "Rearrange, rotate, duplicate and insert pages visually.",
    LayoutGrid,
    "PDF tools",
    true
  ),
  t("edit-pdf", "Edit PDF", "View your PDF and add text, shapes, drawings, images and signatures on any page.", PenLine, "PDF tools", true),
  t("flatten-pdf", "Flatten PDF", "Turn pages into pictures so comments and forms can't be changed.", Layers, "PDF tools"),
  t("repair-pdf", "Repair PDF", "Rebuild a damaged PDF that won't open.", Wrench, "PDF tools"),
  t("protect-pdf", "Protect PDF", "Lock a PDF with a password.", Lock, "PDF tools"),
  t("unlock-pdf", "Unlock PDF", "Remove a password from a PDF you have access to.", Unlock, "PDF tools"),
  t("watermark-pdf", "Add watermark", "Stamp text or an image on every page.", Droplets, "PDF tools"),
  t("page-numbers", "Add page numbers", "Number the pages of any PDF.", Hash, "PDF tools"),
  t("pdf-metadata", "Edit metadata", "Change title, author and keywords.", Info, "PDF tools"),

  // Convert
  t("pdf-to-word", "PDF to Word", "Turn PDFs into editable Word documents.", FileText, "Convert", true),
  t("word-to-pdf", "Word to PDF", "Convert .docx files to PDF.", FileText, "Convert"),
  t("pdf-to-excel", "PDF to Excel", "Pull tables into spreadsheets.", FileSpreadsheet, "Convert"),
  t("excel-to-pdf", "Excel to PDF", "Convert spreadsheets to PDF.", FileSpreadsheet, "Convert"),
  t("pdf-to-powerpoint", "PDF to PowerPoint", "Turn pages into slides.", Presentation, "Convert"),
  t("powerpoint-to-pdf", "PowerPoint to PDF", "Export presentations as PDF.", Presentation, "Convert"),
  t("pdf-to-jpg", "PDF to JPG", "Render each page as an image.", ImageIcon, "Convert", true),
  t("jpg-to-pdf", "JPG to PDF", "Combine images into one PDF.", FileImage, "Convert", true),
  t("pdf-to-png", "PDF to PNG", "Export pages as lossless PNGs.", ImageIcon, "Convert"),
  t("png-to-pdf", "PNG to PDF", "Turn PNG images into a PDF.", FileImage, "Convert"),

  // Image tools
  t("jpg-to-png", "JPG to PNG", "Convert JPG images to PNG.", RefreshCw, "Image tools"),
  t("png-to-jpg", "PNG to JPG", "Convert PNG images to JPG.", RefreshCw, "Image tools"),
  t("webp-convert", "WebP converter", "Convert to and from WebP.", RefreshCw, "Image tools"),
  t("compress-image", "Compress image", "Shrink images with minimal quality loss.", Minimize2, "Image tools"),
  t("resize-image", "Resize image", "Set exact dimensions or a percentage.", Maximize2, "Image tools"),
  t("crop-image", "Crop image", "Trim an image to the area you need.", Crop, "Image tools"),
  t("remove-background", "Remove background", "Cut out the subject of a photo.", Eraser, "Image tools"),

  // OCR
  t("ocr-pdf", "OCR PDF", "Recognise text in scanned PDFs.", ScanText, "OCR", true),
  t("image-to-text", "Image to text", "Extract text from photos and screenshots.", ScanText, "OCR"),
  t("searchable-pdf", "Searchable PDF", "Make scanned PDFs selectable and searchable.", FileSearch, "OCR"),
  t("extract-tables", "Extract tables", "Pull the tables out of a PDF and copy or download each one.", Table, "OCR"),

  // AI tools
  t("chat-pdf", "Chat with PDF", "Ask questions about a document and get answers with page citations.", MessageSquare, "AI tools"),
  t("summarise-pdf", "AI summariser", "Get the key points of long documents.", Sparkles, "AI tools"),
  t("extract-invoice", "Invoice data extraction", "Pull the number, dates, totals and line items out of an invoice.", Receipt, "AI tools"),
  t("extract-contract", "Contract analysis", "Pull out the parties, dates, term, termination and key clauses.", ScrollText, "AI tools"),
  t("compare-pdfs", "Compare PDFs", "See what changed between two versions, sentence by sentence.", GitCompare, "AI tools"),
  t("translate-pdf", "Translate PDF", "Translate the text of a PDF into another language.", Languages, "AI tools"),
  t("key-info", "Key dates and amounts", "List the dates and currency amounts in a PDF, with their pages.", CalendarDays, "AI tools"),];

// A tool is flipped to "live" here only after it works end to end on real files.
const LIVE_SLUGS = new Set([
  "merge-pdf", "split-pdf", "compress-pdf",
  "pdf-to-jpg", "pdf-to-png", "jpg-to-pdf", "png-to-pdf",
  "jpg-to-png", "png-to-jpg", "webp-convert",
  "rotate-pdf", "organize-pages", "edit-pdf", "flatten-pdf", "summarise-pdf", "chat-pdf", "key-info","delete-pages", "extract-invoice", "extract-contract", "compare-pdfs", "translate-pdf", 
  "extract-pages", "reorder-pages", "page-numbers", "watermark-pdf", 
  "protect-pdf", "unlock-pdf", "pdf-metadata", "ocr-pdf",
  "searchable-pdf", "image-to-text", "word-to-pdf", "excel-to-pdf", "repair-pdf",
  "powerpoint-to-pdf", "compress-image", "resize-image", "crop-image", "pdf-to-word", "pdf-to-excel", "pdf-to-powerpoint", "remove-background", "extract-tables",
]);

export const TOOLS: Tool[] = ALL_TOOLS.map((tool) =>
  LIVE_SLUGS.has(tool.slug) ? { ...tool, status: "live" as const } : tool,
);

export const CATEGORIES: ToolCategory[] = ["PDF tools", "Convert", "Image tools", "OCR", "AI tools"];
