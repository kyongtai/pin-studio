
import { json } from "./_lib.js";

export const config = {
  api: {
    bodyParser: false
  }
};

// Vercel 요청 크기 제한을 고려해 4MB로 제한
const MAX_SIZE = 4 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp"
];

// multipart/form-data 이미지 추출
async function readMultipart(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const buffer = Buffer.concat(chunks);
  const contentType = req.headers["content-type"] || "";

  const match = contentType.match(
    /boundary=(?:"([^"]+)"|([^;]+))/i
  );

  if (!match) {
    throw Error("이미지 업로드 형식이 올바르지 않습니다.");
  }

  const boundary = Buffer.from(
    "--" + (match[1] || match[2])
  );

  let position = 0;
  let file = null;

  while ((position = buffer.indexOf(boundary, position)) >= 0) {
    position += boundary.length;

    if (
      buffer.subarray(position, position + 2).toString() === "--"
    ) {
      break;
    }

    if (
      buffer.subarray(position, position + 2).toString() === "\r\n"
    ) {
      position += 2;
    }

    const headerEnd = buffer.indexOf(
      Buffer.from("\r\n\r\n"),
      position
    );

    if (headerEnd < 0) break;

    const next = buffer.indexOf(boundary, headerEnd + 4);

    if (next < 0) break;

    let end = next;

    if (
      buffer.subarray(end - 2, end).toString() === "\r\n"
    ) {
      end -= 2;
    }

    const headers = buffer
      .subarray(position, headerEnd)
      .toString();

    const filename = (
      headers.match(/filename="([^"]*)"/) || []
    )[1];

    if (filename !== undefined) {
      file = {
        name: filename,
        type: (
          headers.match(/content-type:\s*([^\r\n]+)/i) || []
        )[1]?.trim() || "",
        data: buffer.subarray(headerEnd + 4, end)
      };
    }

    position = next;
  }

  return file;
}

// Gemini 응답에서 텍스트 추출
function extractOutput(data) {
  const candidate = data.candidates?.[0];

  if (!candidate) {
    const reason = data.promptFeedback?.blockReason;

    throw Error(
      reason
        ? `Gemini 이미지 분석 차단: ${reason}`
        : "Gemini가 분석 결과를 반환하지 않았습니다."
    );
  }

  const text = (candidate.content?.parts || [])
    .map(part => part.text || "")
    .join("")
    .trim();

  if (!text) {
    throw Error("Gemini 응답에 생성된 텍스트가 없습니다.");
  }

  return text;
}

// JSON 응답 정리
function parseResult(text) {
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  return JSON.parse(cleaned);
}

export default async function handler(req, res) {
  try {
    // POST 요청만 허용
    if (req.method !== "POST") {
      return json(res, 405, {
        error: "POST only"
      });
    }

    // Gemini API 키 확인
    const key = process.env.GEMINI_API_KEY;

    if (!key) {
      return json(res, 503, {
        error: "Vercel 환경변수 GEMINI_API_KEY를 등록하세요."
      });
    }

    // 이미지 추출
    const file = await readMultipart(req);

    if (!file?.data?.length) {
      return json(res, 400, {
        error: "이미지를 선택하세요."
      });
    }

    // 이미지 형식 확인
    if (!ALLOWED_TYPES.includes(file.type)) {
      return json(res, 400, {
        error: "JPG, PNG, WEBP 이미지만 지원합니다."
      });
    }

    // 이미지 용량 확인
    if (file.data.length > MAX_SIZE) {
      return json(res, 413, {
        error: "이미지는 4MB 이하로 선택하세요."
      });
    }

    // Base64 변환
    const imageBase64 = file.data.toString("base64");

    // Gemini 구조화 응답 스키마
    const responseSchema = {
      type: "OBJECT",
      properties: {
        title: {
          type: "STRING"
        },
        description: {
          type: "STRING"
        },
        alt_text: {
          type: "STRING"
        },
        hashtags: {
          type: "ARRAY",
          items: {
            type: "STRING"
          }
        },
        topic_keywords: {
          type: "ARRAY",
          items: {
            type: "STRING"
          }
        }
      },
      required: [
        "title",
        "description",
        "alt_text",
        "hashtags",
        "topic_keywords"
      ],
      propertyOrdering: [
        "title",
        "description",
        "alt_text",
        "hashtags",
        "topic_keywords"
      ]
    };

    const prompt = `
You are an expert Pinterest SEO content strategist.

Analyze the uploaded image carefully.

Create Pinterest metadata in natural, searchable English.

Requirements:

1. Title:
- Under 100 characters.
- Engaging and SEO-friendly.
- Describe the actual image.

2. Description:
- Under 750 characters.
- Natural English.
- Include relevant search keywords.
- Explain the image clearly.

3. Alt text:
- Under 500 characters.
- Accurately describe visible content.
- Avoid keyword stuffing.

4. Hashtags:
- Generate 8 to 12 relevant hashtags.
- Do not include the # symbol.
- Use relevant Pinterest search terms.

5. Topic keywords:
- Generate 8 to 12 short, natural English search phrases.
- These are suggestions for the user to search manually in Pinterest's Tagged Topics picker.
- Prefer specific topics that accurately match the image.
- Do not claim these are verified Pinterest topics or guaranteed selectable.

Important:
- Never invent brands or products.
- Do not describe objects that are not visible.
- Avoid generic or unrelated keywords.
- Return the result in the requested JSON format.
`;

    // Gemini API 요청
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: prompt
                },
                {
                  inlineData: {
                    mimeType: file.type,
                    data: imageBase64
                  }
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1200,
            responseMimeType: "application/json",
            responseSchema
          }
        })
      }
    );

    const data = await response.json();

    // Gemini API 오류 처리
    if (!response.ok) {
      const message =
        data.error?.message ||
        `Gemini API 오류 (${response.status})`;

      console.error("Gemini API error:", message);

      return json(res, response.status, {
        error: message
      });
    }

    // 생성 결과 추출
    const output = extractOutput(data);
    const result = parseResult(output);

    // 데이터 정리
    result.title = String(result.title || "").slice(0, 100);

    result.description = String(
      result.description || ""
    ).slice(0, 800);

    result.alt_text = String(
      result.alt_text || ""
    ).slice(0, 500);

    result.hashtags = (
      Array.isArray(result.hashtags)
        ? result.hashtags
        : []
    )
      .map(tag =>
        String(tag).replace(/^#+/, "").trim()
      )
      .filter(Boolean)
      .slice(0, 15);

    result.topic_keywords = (
      Array.isArray(result.topic_keywords)
        ? result.topic_keywords
        : []
    )
      .map(keyword => String(keyword).trim())
      .filter(Boolean)
      .slice(0, 15);

    // 성공 응답
    return json(res, 200, {
      success: true,
      ...result
    });

  } catch (error) {
    console.error("Gemini generation error:", error);

    return json(res, 500, {
      error:
        error.message ||
        "AI 이미지 분석에 실패했습니다."
    });
  }
}
