export const MAX_TIERS = 6;
export const REWARD_TITLE_MIN = 10;
export const REWARD_AMOUNT_MIN = 100; // KES
export const DELIVERY_DAYS_MAX = 365; // matches the database check
export const QUANTITY_MAX = 100_000;

type Tier = {
  id: string;
  title: string;
  amount: number | null;
  description: string;
  quantityAvailable: number | null;
  deliveryDays: number | null;
};

export type TierErrors = {
  title?: string;
  amount?: string;
  description?: string;
  quantityAvailable?: string;
  deliveryDays?: string;
};

// Errors for each tier, keyed by the tier's id.
export type RewardsErrors = Record<string, TierErrors>;

// A short id that's unique within the page, e.g. "m3x9k2-4f7a1c".
// Only used as a React key, so it doesn't need to be cryptographically
// random.
function tierId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// A blank tier, ready to add to the list.
export function createEmptyTier(): Tier {
  return {
    id: tierId(),
    title: "",
    amount: null,
    description: "",
    quantityAvailable: null,
    deliveryDays: null,
  };
}

export function validateTier(tier: Tier, goal: number | null): TierErrors {
  const errors: TierErrors = {};

  const title = tier.title.trim();
  if (!title) errors.title = "Give this reward a title";
  else if (title.length < REWARD_TITLE_MIN)
    errors.title = `Title must be at least ${REWARD_TITLE_MIN} characters`;

  const { amount } = tier;
  if (amount === null || Number.isNaN(amount))
    errors.amount = "Set the contribution amount";
  else if (!Number.isInteger(amount))
    errors.amount = "Use whole shillings, with no cents";
  else if (amount < REWARD_AMOUNT_MIN)
    errors.amount = `Amount must be at least KES ${REWARD_AMOUNT_MIN.toLocaleString()}`;
  else if (goal !== null && amount > goal)
    errors.amount = "Amount can't be more than your funding goal";

  const description = tier.description.trim();
  if (!description) errors.description = "Describe what contributors get";

  // Required: contributors want to know roughly when they'll get it
  const { deliveryDays } = tier;
  if (deliveryDays === null || Number.isNaN(deliveryDays))
    errors.deliveryDays = "Say roughly how many days delivery will take";
  else if (!Number.isInteger(deliveryDays) || deliveryDays < 1)
    errors.deliveryDays = "Use a whole number of days, at least 1";
  else if (deliveryDays > DELIVERY_DAYS_MAX)
    errors.deliveryDays = `Delivery can be at most ${DELIVERY_DAYS_MAX} days`;

  // Optional: blank means unlimited
  const { quantityAvailable } = tier;
  if (quantityAvailable !== null && !Number.isNaN(quantityAvailable)) {
    if (!Number.isInteger(quantityAvailable) || quantityAvailable < 1)
      errors.quantityAvailable =
        "Use a whole number, at least 1, or leave it blank for unlimited";
    else if (quantityAvailable > QUANTITY_MAX)
      errors.quantityAvailable = `Limit can be at most ${QUANTITY_MAX.toLocaleString()}, or leave it blank for unlimited`;
  }

  return errors;
}

// Only tiers with problems appear in the result.
// An empty object means the step is valid. Zero tiers is allowed:
// rewards are optional.
export function validateRewards(
  rewards: Tier[],
  goal: number | null,
): RewardsErrors {
  const errors: RewardsErrors = {};
  for (const tier of rewards) {
    const tierErrors = validateTier(tier, goal);
    if (Object.keys(tierErrors).length > 0) errors[tier.id] = tierErrors;
  }
  return errors;
}
