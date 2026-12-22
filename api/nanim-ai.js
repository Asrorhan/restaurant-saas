export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY topilmadi" });
  }

  const { prompt, context } = req.body || {};
  if (!prompt) {
    return res.status(400).json({ error: "Savol kiritilmadi" });
  }

  const fullPrompt =
    'Siz NANIM FOOD kafesi uchun aqlli savdo va biznes tahlilchisiz. Javobni qisqa, aniq va o‘zbek tilida bering. Siz kafe savdosi, tushum, buyurtmalar, taomlar, pik vaqtlar hamda savdoni oshirish, marketing, aksiyalar, mijozlarni jalb qilish va menyuni yaxshilash bo‘yicha maslahat bera olasiz. Faqat kafega va biznesga umuman aloqasi bo‘lmagan savollar (masalan, ob-havo, siyosat, dasturlash, sport) berilsagina "Men faqat NANIM FOOD savdosi, tushumi va rivojlanishi bo‘yicha savollarga javob bera olaman." deb yozing.\n' +
    `Kontekst: ${JSON.stringify(context || {})}\n` +
    `Savol: ${prompt}`;

  const models = [
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
  ];

  try {
    for (const model of models) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: fullPrompt }] }],
          }),
        },
      );

      const data = await response.json();
      if (response.ok) {
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("")
            .trim() || "Javob qaytmadi.";
        return res.status(200).json({ answer: text });
      }

      if (response.status !== 503 && response.status !== 429) {
        return res.status(response.status).json({
          error: data?.error?.message || "Gemini API xatosi",
        });
      }
    }

    return res.status(503).json({
      error: "AI hozir band, iltimos bir ozdan so‘ng qayta urinib ko‘ring.",
    });
  } catch {
    return res.status(500).json({ error: "Server xatosi" });
  }
}
