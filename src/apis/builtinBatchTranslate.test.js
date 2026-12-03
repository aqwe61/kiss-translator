// 内置 AI 批量翻译"合并/拆分/回退"纯逻辑单元测试。
import {
  runBuiltinBatchTranslate,
  splitBatchedTranslation,
} from "./builtinBatchTranslate";

const makeTranslateOne = (impl) => jest.fn(impl);

describe("splitBatchedTranslation", () => {
  test("换行与 <br> 都归一为分段", () => {
    expect(splitBatchedTranslation("一\n二\n三")).toEqual(["一", "二", "三"]);
    expect(splitBatchedTranslation("一<br>二<br />三")).toEqual(["一", "二", "三"]);
  });
});

describe("runBuiltinBatchTranslate", () => {
  test("空输入返回空数组", async () => {
    const one = makeTranslateOne(async () => ["", "", ""]);
    await expect(runBuiltinBatchTranslate([], { translateOne: one })).resolves.toEqual([]);
    expect(one).not.toHaveBeenCalled();
  });

  test("单段直接翻译一次", async () => {
    const one = makeTranslateOne(async () => ["你好", "en", ""]);
    const result = await runBuiltinBatchTranslate(["hello"], { translateOne: one });
    expect(one).toHaveBeenCalledTimes(1);
    expect(result).toEqual([["你好", "en"]]);
  });

  test("多段合并为一次调用并按换行拆回各段", async () => {
    // encodeHTMLTranslationText 会把换行转成 <br>，translateOne 收到的应是合并文本。
    let received;
    const one = makeTranslateOne(async (text) => {
      received = text;
      return ["第一行<br>第二行<br>第三行", "en", ""];
    });
    const result = await runBuiltinBatchTranslate(
      ["line one", "line two", "line three"],
      { translateOne: one }
    );
    expect(one).toHaveBeenCalledTimes(1);
    expect(received).toBe("line one<br>line two<br>line three");
    expect(result).toEqual([
      ["第一行", "en"],
      ["第二行", "en"],
      ["第三行", "en"],
    ]);
  });

  test("译文行数与输入段数不符时回退逐段翻译", async () => {
    const one = makeTranslateOne()
      .mockResolvedValueOnce(["只有一行", "en", ""])
      .mockResolvedValueOnce(["译文一", "en", ""])
      .mockResolvedValueOnce(["译文二", "en", ""]);
    const result = await runBuiltinBatchTranslate(["one", "two"], {
      translateOne: one,
    });
    expect(result).toEqual([
      ["译文一", "en"],
      ["译文二", "en"],
    ]);
    // 1 次合并尝试 + 2 次逐段回退。
    expect(one).toHaveBeenCalledTimes(3);
  });

  test("合并调用报错时回退逐段翻译", async () => {
    const one = makeTranslateOne()
      .mockRejectedValueOnce(new Error("generic failure"))
      .mockResolvedValueOnce(["译文一", "en", ""])
      .mockResolvedValueOnce(["译文二", "en", ""]);
    const result = await runBuiltinBatchTranslate(["one", "two"], {
      translateOne: one,
    });
    expect(result).toEqual([
      ["译文一", "en"],
      ["译文二", "en"],
    ]);
    expect(one).toHaveBeenCalledTimes(3);
  });

  test("合并返回空结果或报错信息时回退逐段翻译", async () => {
    const one = makeTranslateOne()
      .mockResolvedValueOnce(["", "en", "some error"])
      .mockResolvedValueOnce(["译文一", "en", ""])
      .mockResolvedValueOnce(["译文二", "en", ""]);
    const result = await runBuiltinBatchTranslate(["one", "two"], {
      translateOne: one,
    });
    expect(result).toEqual([
      ["译文一", "en"],
      ["译文二", "en"],
    ]);
    expect(one).toHaveBeenCalledTimes(3);
  });
});
