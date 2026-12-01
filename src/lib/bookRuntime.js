import { BOOK_SPEC, COVER_OPTIONS, DEFAULT_COVER_ID, PDF_URL, pickQuality } from "../config/book.config";
import manifest from "../data/book-manifest.json";
import { PdfSource } from "./pdf/pdfSource";
import { TextureManager } from "./textures/TextureManager";
import { buildBookModel } from "./bookModel";

let runtime = null;

/** Capas: avanço só em cima e embaixo (mesma largura das folhas, para a curva da capa
 *  ser idêntica à das folhas e ela não atravessar o miolo). */
function regionFor(pageNo) {
  const oh = Math.min(BOOK_SPEC.coverOverhangMm, 3);
  const last = manifest.pageCount;
  if (pageNo === 1 || (last % 2 === 0 && pageNo === last - 1)) return { left: 0, right: 0, top: oh, bottom: oh }; // frente da folha (lombada à esquerda)
  if (pageNo === 2 || pageNo === last) return { left: 0, right: 0, top: oh, bottom: oh }; // verso (lombada à direita)
  return {};
}

/** Cria (uma única vez) modelo físico, fonte do PDF e gerenciador de texturas. */
export function initBook() {
  if (runtime) return runtime;
  runtime = (async () => {
    const model = buildBookModel();
    const pdf = await new PdfSource(PDF_URL).open();
    if (pdf.pageCount !== manifest.pageCount) {
      throw new Error(
        `O PDF tem ${pdf.pageCount} páginas, mas o manifesto foi gerado para ${manifest.pageCount}. Rode "npm run manifest".`
      );
    }
    const manager = new TextureManager(pdf, pickQuality(), regionFor);
    const covers = new Map();
    async function selectCover(id) {
      const option = COVER_OPTIONS.find((cover) => cover.id === id);
      if (!option) throw new Error("Capa desconhecida");
      let source = pdf;
      if (option.url) {
        if (!covers.has(id)) {
          const alternative = await new PdfSource(option.url).open();
          if (alternative.pageCount !== 1) {
            alternative.destroy();
            throw new Error("A proposta de capa precisa ter uma página.");
          }
          covers.set(id, alternative);
        }
        source = covers.get(id);
      }
      manager.setCoverSource(source);
    }
    let initialCover = DEFAULT_COVER_ID;
    try {
      await selectCover(initialCover);
    } catch (error) {
      console.warn("[livro] falha ao abrir a capa inicial", error);
      initialCover = COVER_OPTIONS[0].id;
    }
    if (typeof window !== "undefined") window.__livro = { model, manager };
    return { model, manager, pdf, selectCover, initialCover };
  })();
  return runtime;
}
