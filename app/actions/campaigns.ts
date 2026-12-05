"use server";

import {
  type CalendarDate,
  parseDate,
  Time,
  toCalendarDateTime,
  toZoned,
} from "@internationalized/date";
import { createClient } from "@/lib/supabase/server";
import { CAMPAIGN_TIME_ZONE } from "@/lib/campaignDates";
import { slugify } from "@/lib/slugify";
import { validateBasics } from "@/lib/validation/campaignBasics";
import { validateStoryStep } from "@/lib/validation/campaignStory";
import { validateFunding } from "@/lib/validation/campaignFunding";
import { MAX_TIERS, validateRewards } from "@/lib/validation/campaignRewards";

const COVER_BUCKET = "campaign-covers";

export type SubmitCampaignResult =
  | { success: true; slug: string }
  // `step` says which wizard step to send the user back to, if any
  | { success: false; message: string; step?: number };

// ─── Submit Campaign ──────────────────────────────────────────────────────────
// Saves a finished campaign as "pending_review":
//   1. check the user is logged in
//   2. read and re-validate every field (browser checks can be bypassed)
//   3. upload the cover image to Storage
//   4. insert the campaign with a unique slug
//   5. insert its rewards
// If a later step fails, earlier ones are undone so nothing is left half-saved.

export async function submitCampaign(
  formData: FormData,
): Promise<SubmitCampaignResult> {
  const supabase = await createClient();

  // 1. Logged in?
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      success: false,
      message: "Your session has expired. Please log in again.",
    };
  }

  // 2. Read the form…
  const title = text(formData, "title").trim();
  const category = text(formData, "category");
  const story = text(formData, "story").trim();
  const goal = wholeNumber(text(formData, "goal"));
  const startDate = calendarDate(text(formData, "startDate"));
  const endDate = calendarDate(text(formData, "endDate"));
  const coverEntry = formData.get("coverImage");
  const coverImage = coverEntry instanceof File ? coverEntry : null;
  const rewards = parseRewards(text(formData, "rewards"));

  if (rewards === null) {
    return { success: false, message: "Your rewards couldn't be read.", step: 4 };
  }

  // …and run the same checks as the wizard, in step order
  const checks = [
    validateBasics({ title, category, coverImage }),
    validateStoryStep({ story }),
    validateFunding({ goal, startDate, endDate }),
    validateRewards(rewards, goal),
  ];
  const firstBad = checks.findIndex((e) => Object.keys(e).length > 0);
  if (firstBad !== -1) {
    return {
      success: false,
      message: "Some details need fixing before you can submit.",
      step: firstBad + 1,
    };
  }
  if (rewards.length > MAX_TIERS) {
    return {
      success: false,
      message: `You can add up to ${MAX_TIERS} reward tiers.`,
      step: 4,
    };
  }
  // Validation passed, so these are set. This tells TypeScript.
  if (!coverImage || goal === null || !startDate || !endDate) {
    return { success: false, message: "Something went wrong. Please try again." };
  }

  // 3. Upload the cover into the user's own folder (required by the
  //    Storage policies), under a random name so files never clash.
  const extension = EXTENSIONS[coverImage.type] ?? "jpg";
  const coverPath = `${user.id}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(COVER_BUCKET)
    .upload(coverPath, coverImage, {
      contentType: coverImage.type,
      upsert: false,
    });
  if (uploadError) {
    console.error("Cover upload failed:", uploadError);
    return {
      success: false,
      message: "We couldn't upload your cover image. Please try again.",
    };
  }

  const {
    data: { publicUrl: coverUrl },
  } = supabase.storage.from(COVER_BUCKET).getPublicUrl(coverPath);

  // Undo the upload if anything after this point fails
  const removeCover = () =>
    supabase.storage.from(COVER_BUCKET).remove([coverPath]);

  // 4. Insert the campaign. The end date is stored as the last second of
  //    that day in Nairobi, so "ends 1 Dec" runs through all of 1 Dec in Kenya.
  const deadline = toZoned(
    toCalendarDateTime(endDate, new Time(23, 59, 59)),
    CAMPAIGN_TIME_ZONE,
  ).toAbsoluteString();

  const campaignRow = {
    creator_id: user.id,
    title,
    category,
    story,
    cover_image_url: coverUrl,
    goal_amount: goal,
    start_date: startDate.toString(),
    deadline,
    status: "pending_review",
  };

  // Slugs must be unique. Other creators' unpublished campaigns are hidden
  // from this user by RLS, so we can't look the slug up first. Instead,
  // try "my-title", then "my-title-2", "my-title-3"…, and let the database's
  // unique constraint (error 23505) tell us when a slug is taken.
  const baseSlug = slugify(title);
  let campaign: { id: string; slug: string } | null = null;

  for (let attempt = 1; attempt <= 6 && !campaign; attempt++) {
    const slug =
      attempt === 1
        ? baseSlug
        : attempt < 6
          ? `${baseSlug}-${attempt}`
          : `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`; // last resort

    const { data, error } = await supabase
      .from("campaigns")
      .insert({ ...campaignRow, slug })
      .select("id, slug")
      .single();

    if (!error) {
      campaign = data;
    } else if (error.code !== "23505") {
      console.error("Campaign insert failed:", error);
      await removeCover();
      return {
        success: false,
        message: "We couldn't save your campaign. Please try again.",
      };
    }
  }

  if (!campaign) {
    await removeCover();
    return {
      success: false,
      message: "We couldn't save your campaign. Please try again.",
    };
  }

  // 5. Insert the rewards, if any
  if (rewards.length > 0) {
    const { error: rewardsError } = await supabase.from("rewards").insert(
      rewards.map((r) => ({
        campaign_id: campaign.id,
        title: r.title.trim(),
        description: r.description.trim(),
        amount: r.amount,
        quantity_available: r.quantityAvailable,
        delivery_days: r.deliveryDays,
      })),
    );

    if (rewardsError) {
      console.error("Rewards insert failed:", rewardsError);
      // Deleting the campaign also deletes any rewards (on delete cascade)
      await supabase.from("campaigns").delete().eq("id", campaign.id);
      await removeCover();
      return {
        success: false,
        message: "We couldn't save your rewards. Please try again.",
      };
    }
  }

  return { success: true, slug: campaign.slug };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const EXTENSIONS: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

// A text field from the form, or "" if it's missing or a file
function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

// "500000" → 500000, "" → null. Validation rejects anything not whole.
function wholeNumber(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

// "2026-12-01" → CalendarDate, or null if empty or not a real date
function calendarDate(value: string): CalendarDate | null {
  if (!value) return null;
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

type ParsedReward = {
  id: string;
  title: string;
  amount: number | null;
  description: string;
  quantityAvailable: number | null;
  deliveryDays: number | null;
};

// The rewards JSON from the form, in the shape the validator expects.
// Returns null if it isn't a list. Ids are only used to key error messages.
function parseRewards(json: string): ParsedReward[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json || "[]");
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;

  return raw.map((r, i) => {
    const item = (r ?? {}) as Record<string, unknown>;
    return {
      id: `reward-${i}`,
      title: typeof item.title === "string" ? item.title : "",
      amount: typeof item.amount === "number" ? item.amount : null,
      description: typeof item.description === "string" ? item.description : "",
      quantityAvailable:
        typeof item.quantityAvailable === "number" ? item.quantityAvailable : null,
      deliveryDays:
        typeof item.deliveryDays === "number" ? item.deliveryDays : null,
    };
  });
}
