import { fresh, api, json } from "./_lib.js";

export const config = {
  api: {
    bodyParser: false
  }
};

// 이미지 및 폼 데이터 처리
async function multipart(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const buffer = Buffer.concat(chunks);
  const contentType = req.headers["content-type"] || "";
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);

  if (!match) {
    throw Error("multipart/form-data required");
  }

  const boundary = Buffer.from("--" + (match[1] || match[2]));
  let position = 0;
  const fields = {};
  let file = null;

  while ((position = buffer.indexOf(boundary, position)) >= 0) {
    position += boundary.length;

    if (buffer.subarray(position, position + 2).toString() === "--") break;
    if (buffer.subarray(position, position + 2).toString() === "\r\n") position += 2;

    const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), position);
    if (headerEnd < 0) break;

    const nextBoundary = buffer.indexOf(boundary, headerEnd + 4);
    if (nextBoundary < 0) break;

    let end = nextBoundary;
    if (buffer.subarray(end - 2, end).toString() === "\r\n") end -= 2;

    const headers = buffer.subarray(position, headerEnd).toString();
    const name = (headers.match(/name="([^"]+)"/) || [])[1];
    const filename = (headers.match(/filename="([^"]*)"/) || [])[1];
    const data = buffer.subarray(headerEnd + 4, end);

    if (filename !== undefined) {
      file = {
        name: filename,
        type: (headers.match(/content-type:\s*([^\r\n]+)/i) || [])[1] ||
          "application/octet-stream",
        data
      };
    } else if (name) {
      fields[name] = data.toString();
    }

    position = nextBoundary;
  }

  return { fields, file };
}

// Pinterest 게시: 이미지를 별도 스토리지에 저장하지 않고 Base64로 직접 전달
export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return json(res, 405, { error: "POST only" });
    }

    const session = await fresh(req, res);
    if (!session) {
      return json(res, 401, { error: "Pinterest 계정을 연결하세요." });
    }

    const { fields, file } = await multipart(req);

    if (!file?.data?.length) {
      return json(res, 400, { error: "이미지를 선택하세요." });
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      return json(res, 400, { error: "JPG, PNG, WEBP 이미지만 가능합니다." });
    }

    if (file.data.length > 15 * 1024 * 1024) {
      return json(res, 413, { error: "이미지는 15MB 이하로 선택하세요." });
    }

    if (!fields.board_id) {
      return json(res, 400, { error: "보드를 선택하세요." });
    }

    const payload = {
      board_id: fields.board_id,
      title: (fields.title || "").slice(0, 100),
      description: (fields.description || "").slice(0, 800),
      link: fields.link || "https://kyungtai.redbubble.com",
      alt_text: (fields.alt_text || "").slice(0, 500),
      media_source: {
        source_type: "image_base64",
        content_type: file.type,
        data: file.data.toString("base64")
      }
    };

    const pin = await api("/pins", session.access_token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    return json(res, 200, { success: true, pin });
  } catch (error) {
    console.error("Publish error:", error);
    return json(res, error.status || 500, {
      error: error.message || "게시 중 오류가 발생했습니다."
    });
  }
}
