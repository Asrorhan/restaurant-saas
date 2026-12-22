export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY sozlanmagan" });
  }

  const { prompt, context } = req.body || {};
  if (!prompt || typeof prompt !== "string") {
    return res.status(400).json({ error: "Savol (prompt) kiritilmadi" });
  }

  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text:
                    "Siz NANIM FOOD restoran tahlilchisiz. Javobni qisqa, aniq va o‘zbek tilida bering.\n" +
                    `Kontekst: ${JSON.stringify(context || {})}\n` +
                    `Savol: ${prompt}`,
                },
              ],
            },
          ],
        }),
      },
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Gemini API xatosi",
      });
    }

    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim() || "Javob qaytmadi.";

    return res.status(200).json({ answer: text });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server xatosi" });
  }
}
