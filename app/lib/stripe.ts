/**
 * Minimal Stripe.js loader. Stripe requires Stripe.js to be loaded from js.stripe.com (PCI scope),
 * so this injects the official script instead of bundling a copy. Only the surface the checkout
 * uses is typed.
 */

export type StripeConfirmResult = { error?: { message?: string }; paymentIntent?: { id: string; status: string } };
/** Payload of the Express Checkout Element's "ready" event. */
export type ExpressReadyEvent = { availablePaymentMethods?: Record<string, boolean> | null };
/** Payload of the Express Checkout Element's "confirm" event (Apple Pay, Google Pay, Link). */
export type ExpressConfirmEvent = { expressPaymentType?: string; paymentFailed?: (options?: { reason?: string }) => void };
export type StripePaymentElement = {
  mount: (el: HTMLElement) => void;
  destroy: () => void;
  on?: (event: string, handler: (payload: ExpressReadyEvent & ExpressConfirmEvent) => void) => void;
};
export type StripeElements = { create: (type: "payment" | "expressCheckout", options?: Record<string, unknown>) => StripePaymentElement };
export type StripeClient = {
  elements: (options: { clientSecret: string; appearance?: Record<string, unknown> }) => StripeElements;
  confirmPayment: (options: {
    elements: StripeElements;
    confirmParams: { return_url: string; receipt_email?: string };
    redirect: "if_required";
  }) => Promise<StripeConfirmResult>;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeClient;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.Stripe) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/v3";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Could not load Stripe. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

const clients = new Map<string, StripeClient>();

export async function loadStripe(publishableKey: string): Promise<StripeClient> {
  await loadScript();
  if (!window.Stripe) throw new Error("Stripe failed to initialise.");
  let client = clients.get(publishableKey);
  if (!client) {
    client = window.Stripe(publishableKey);
    clients.set(publishableKey, client);
  }
  return client;
}

/** Stripe Elements appearance matching the storefront's current light or dark theme. */
export function stripeAppearance(): Record<string, unknown> {
  const root = document.documentElement;
  const pref = root.getAttribute("data-theme");
  const dark = pref === "dark" || (pref !== "light" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  return dark
    ? { theme: "night", variables: { colorPrimary: "#f1b7c4", colorBackground: "#1f171b", colorText: "#f4efe9", borderRadius: "0px" } }
    : { theme: "flat", variables: { colorPrimary: "#e53255", colorText: "#171214", borderRadius: "0px" } };
}
