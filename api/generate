
import { json } from "./_lib.js";

export const config = { api: { bodyParser: false } };

const MAX_SIZE = 15 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function readMultipart(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);

  const buffer = Buffer.concat(chunks);
  const contentType = req.headers["content-type"] || "";
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);

  if (!match) throw Error("multipart/form-data 형식이 필요합니다.");

  const boundary = Buffer.from("--" + (match[1] || match[2]));
  let position = 0;
  let file = null;

  while ((position = buffer.indexOf(boundary, position)) >= 0) {
    position += boundary.length;

    if (buffer.subarray(position, position + 2).toString() === "--") break;
    if (buffer.subarray(position, position + 2).toString() === "\r\n") position += 2;

    const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), position);
    if (headerEnd < 0) break;

    const next = buffer.indexOf(boundary, headerEnd + 4);
    if (next < 0) break;

    let end = next;
    if (buffer.subarray(end - 2, end).toString() === "\r\n") end -= 2;

    const headers = buffer.subarray(position, headerEnd).toString();
    const filename = (headers.match(/filename="([^"]*)"/) || [])[1];

    if (filename !== undefined) {
      file = {
        name: filename,
        type: (headers.match(/content-type:\s*([^\r\n]+)/i) || [])[1] || "",
        data: buffer.subarray(headerEnd + 4, end)
      };
    }

    position = next;
  }

  return file;
}

function extractOutput(data) {
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) {
        return content.text;
      }
    }
  }
  throw Error("AI 응답을 읽을 수 없습니다.");
}

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return json(res, 405, { error: "POST only" });
    }

    const key = process.env.OPENAI_API_KEY;
    if (!key) {
      return json(res, 503, {
        error: "Vercel 환경변수 OPENAI_API_KEY를 등록하세요."
      });
    }

    const file = await readMultipart(req);

    if (!file?.data?.length) {
      return json(res, 400, { error: "이미지를 선택하세요." });
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return json(res, 400, {
        error: "JPG, PNG, WEBP 이미지만 지원합니다."
      });
    }

    if (file.data.length > MAX_SIZE) {
      return json(res, 413, {
        error: "이미지는 15MB 이하로 선택하세요."
      });
    }

    const imageUrl =
      `data:${file.type};base64,${file.data.toString("base64")}`;

    const schema = {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        alt_text: { type: "string" },
        hashtags: {
          type: "array",
          items: { type: "string" }
        }
      },
      required: ["title", "description", "alt_text", "hashtags"],
      additionalProperties: false
    };

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions: [
          "You are an expert Pinterest content strategist.",
          "Analyze the uploaded image carefully.",
          "Write all generated content in natural, searchable English.",
          "Create an appealing Pinterest title under 100 characters.",
          "Write a useful SEO-friendly description under 750 characters.",
          "Write concise, accurate accessibility alt text under 500 characters.",
          "Generate 8 to 12 relevant Pinterest hashtags.",
          "Hashtags must be relevant to the actual image.",
          "Return hashtags without the # symbol.",
          "Do not invent brands, products, or details not visible in the image."
        ].join(" "),
        input: [{
          role: "user",
          content: [
            {
              type: "input_text",
              text: "Create Pinterest metadata for this image."
            },
            {
              type: "input_image",
              image_url: imageUrl,
              detail: "high"
            }
          ]
        }],
        text: {
          format: {
            type: "json_schema",
            name: "pinterest_metadata",
            strict: true,
            schema
          }
        },
        max_output_tokens: 1200
      })
    });

    const data = await response.json();

    if (!response.ok) {
      const message =
        data.error?.message || `OpenAI API 오류 (${response.status})`;
      return json(res, response.status, { error: message });
    }

    const result = JSON.parse(extractOutput(data));

    result.title = String(result.title || "").slice(0, 100);
    result.description = String(result.description || "").slice(0, 800);
    result.alt_text = String(result.alt_text || "").slice(0, 500);
    result.hashtags = (result.hashtags || [])
      .map(tag => String(tag).replace(/^#+/, "").trim())
      .filter(Boolean)
      .slice(0, 15);

    return json(res, 200, {
      success: true,
      ...result
    });

  } catch (error) {
    console.error("AI generation error:", error);
    return json(res, 500, {
      error: error.message || "AI 이미지 분석에 실패했습니다."
    });
  }
}
