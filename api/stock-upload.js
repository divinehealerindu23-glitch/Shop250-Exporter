import { handleUpload } from "@vercel/blob/client";

const ADMIN_EMAIL = "sachinnbchoudhary@gmail.com";
const FIREBASE_API_KEY = "AIzaSyCNigQmYoPAkeE9x4HNKcaG6Y3NUmy85y4";

async function verifyStoreManager(request) {
  const header = request.headers?.authorization || "";
  const idToken = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!idToken) return false;

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );

  if (!response.ok) return false;
  const data = await response.json();
  const user = data.users?.[0];
  return user?.email === ADMIN_EMAIL && user?.emailVerified === true;
}

export default async function handler(request, response) {
  if (request.method !== "POST") {
    return response.status(405).json({ error: "Method not allowed" });
  }

  try {
    const result = await handleUpload({
      request,
      body: request.body,
      onBeforeGenerateToken: async (pathname) => {
        const authorised = await verifyStoreManager(request);
        if (!authorised) {
          throw new Error("Please sign in with the authorised, verified Stock Manager account.");
        }

        if (!pathname.startsWith("products/") || pathname.includes("..")) {
          throw new Error("Invalid product image path.");
        }

        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
          maximumSizeInBytes: 8 * 1024 * 1024,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ email: ADMIN_EMAIL })
        };
      }
    });

    return response.status(200).json(result);
  } catch (error) {
    return response.status(400).json({ error: error.message || "Image upload could not be authorised." });
  }
}
