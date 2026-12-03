/**
 * 内置 AI 批量翻译的"合并/拆分/回退"纯逻辑。
 *
 * 单独成模块以便无重型依赖地单元测试：本文件不 import apis/index.js，
 * 只接收调用方注入的单段翻译函数 translateOne。
 */
import {
  decodeHTMLLineBreaks,
  encodeHTMLTranslationText,
} from "../libs/html";

/**
 * 把译文按换行拆回各段。textFormat=html 时译文里是 <br>，纯文本时已是换行，
 * 统一归一为 \n 再拆分。
 * @param {string} translated 合并译文
 * @returns {string[]} 各段译文
 */
export const splitBatchedTranslation = (translated) =>
  decodeHTMLLineBreaks(String(translated || "")).split("\n");

/**
 * 批量翻译调度：多段合并为一次调用，按换行拆回；任何异常（报错、空结果、
 * 行数不匹配）都回退为逐段翻译，保证不错位、不串段。
 *
 * @param {string[]} texts 待翻译的多段文本
 * @param {Object} opts
 * @param {(text: string) => Promise<[string,string,string]>} opts.translateOne
 *   单段翻译函数，返回 [译文, 最终源语言, 错误信息]
 * @returns {Promise<Array<[string,string]>>} 每段对应的 [译文, 最终源语言]
 */
export const runBuiltinBatchTranslate = async (texts, { translateOne }) => {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  // 单段直接走单段路径，避免多余的合并/拆分开销。
  if (texts.length === 1) {
    const [trText, srLang] = await translateOne(texts[0]);
    return [[trText, srLang]];
  }

  // 逐段回退：合并路径失败时的兜底。
  const fallback = () =>
    Promise.all(
      texts.map(async (text) => {
        const [trText, srLang] = await translateOne(text);
        return [trText, srLang];
      })
    );

  try {
    // 用换行合并；encodeHTMLTranslationText 把换行转成 <br> 交给引擎，
    // 引擎回传后由 splitBatchedTranslation 还原换行，结构可被保留。
    const merged = encodeHTMLTranslationText(texts.join("\n"));
    const [trText, srLang, error] = await translateOne(merged);
    if (error || !trText) return fallback();

    const lines = splitBatchedTranslation(trText);
    if (lines.length !== texts.length) return fallback();
    return texts.map((_, i) => [lines[i], srLang]);
  } catch (error) {
    return fallback();
  }
};
