import type { CampaignData } from "./types";

// Packs the wizard's data into FormData for the submitCampaign server action.
// Server actions can receive text and files, but not objects like
// CalendarDate, so:
//   dates   → "2026-12-01"
//   numbers → "500000"
//   rewards → a JSON string (the browser-only `id` is left out)
//   cover   → the (compressed) image file
export function toCampaignFormData(data: CampaignData, cover: File): FormData {
  const formData = new FormData();

  formData.set("title", data.title);
  formData.set("category", data.category);
  formData.set("story", data.story);
  formData.set("goal", data.goal === null ? "" : String(data.goal));
  formData.set("startDate", data.startDate?.toString() ?? "");
  formData.set("endDate", data.endDate?.toString() ?? "");
  formData.set(
    "rewards",
    JSON.stringify(
      data.rewards.map(
        ({ title, amount, description, quantityAvailable, deliveryDays }) => ({
          title,
          amount,
          description,
          quantityAvailable,
          deliveryDays,
        }),
      ),
    ),
  );
  formData.set("coverImage", cover);

  return formData;
}
