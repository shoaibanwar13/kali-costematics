/**
 * Generated from backend/app/defaults.py (SETTINGS): the fallback for any key missing from GET /admin/settings.
 * Regenerate if defaults.py changes.
 */
export const SETTING_DEFAULTS: Record<string, unknown> = {
  "theme": {
    "colors": {
      "ink": "#171214",
      "plum": "#41152f",
      "lacquer": "#e53255",
      "powder": "#f1b7c4",
      "ivory": "#f4efe9",
      "paper": "#fbf9f6",
      "metal": "#c7c0b9",
      "line": "rgba(23,18,20,0.18)",
      "muted": "#6d6266",
      "onDark": "#ffffff"
    },
    "fonts": {
      "display": "fraunces",
      "sans": "geist"
    },
    "motion": {
      "fast": 180,
      "base": 250,
      "slow": 400,
      "drawer": 420,
      "easing": [
        0.7,
        0,
        0.2,
        1
      ]
    },
    "tones": {
      "porcelain": {
        "field": "#e7d0be",
        "halo": [
          "#f4e7dc"
        ],
        "haloKind": "solid"
      },
      "berry": {
        "field": "#d9a4af",
        "halo": [
          "#9f2447"
        ],
        "haloKind": "solid"
      },
      "ink": {
        "field": "#d6d2cd",
        "halo": [
          "#262124"
        ],
        "haloKind": "solid"
      },
      "carbon": {
        "field": "#d6d2cd",
        "halo": [
          "#262124"
        ],
        "haloKind": "solid"
      },
      "chrome": {
        "field": "#d6d4d0",
        "halo": [
          "#f8f7f4",
          "#8a8582",
          "#edebe7"
        ],
        "haloKind": "linear",
        "haloAngle": 135
      },
      "coral": {
        "field": "#e2b09f",
        "halo": [
          "#e2686a"
        ],
        "haloKind": "solid"
      },
      "milk": {
        "field": "#e8e1d7",
        "halo": [
          "#fbf8f1"
        ],
        "haloKind": "solid"
      },
      "blush": {
        "field": "#e8cbd0",
        "halo": [
          "#bf6f86"
        ],
        "haloKind": "solid"
      }
    },
    "shapes": {
      "bottle": {
        "w": 96,
        "h": 190,
        "radii": [
          9,
          9,
          21,
          21
        ],
        "bodyKind": "linear",
        "body": [
          "#b99175",
          "#e1bc9e",
          "#8e664e"
        ],
        "bodyStops": [
          0,
          0.45,
          1
        ],
        "labelY": 0.55,
        "cap": {
          "w": 68,
          "h": 47,
          "dy": -44,
          "radii": [
            8,
            8,
            2,
            2
          ],
          "kind": "linear",
          "fill": [
            "#171214",
            "#5b5054",
            "#171214"
          ]
        }
      },
      "stick": {
        "w": 74,
        "h": 190,
        "radii": [
          4,
          4,
          12,
          12
        ],
        "bodyKind": "linear",
        "body": [
          "#2b2024",
          "#5a484f",
          "#180f12"
        ],
        "bodyStops": [
          0,
          0.45,
          1
        ],
        "labelY": 0.55,
        "cap": {
          "w": 46,
          "h": 70,
          "dy": -58,
          "radii": [
            22,
            22,
            2,
            2
          ],
          "kind": "solid",
          "fill": [
            "#8f183d"
          ]
        }
      },
      "tube": {
        "w": 64,
        "h": 230,
        "radii": [
          28,
          28,
          28,
          28
        ],
        "bodyKind": "linear",
        "body": [
          "#2b2024",
          "#5a484f",
          "#180f12"
        ],
        "bodyStops": [
          0,
          0.45,
          1
        ],
        "labelY": 0.6,
        "cap": {
          "w": 66,
          "h": 55,
          "dy": -1,
          "radii": [
            28,
            28,
            0,
            0
          ],
          "kind": "none",
          "fill": [],
          "strokeBottom": "#85777d"
        }
      },
      "jar": {
        "w": 150,
        "h": 90,
        "radii": [
          25,
          25,
          35,
          35
        ],
        "bodyKind": "linear",
        "body": [
          "#a65670",
          "#dd98ad",
          "#74334b"
        ],
        "bodyStops": [
          0,
          0.5,
          1
        ],
        "labelY": 0.5,
        "cap": {
          "w": 154,
          "h": 38,
          "dy": -33,
          "radii": [
            22,
            22,
            5,
            5
          ],
          "kind": "solid",
          "fill": [
            "#2d2226"
          ]
        }
      },
      "compact": {
        "w": 160,
        "h": 160,
        "radii": [
          80,
          80,
          80,
          80
        ],
        "bodyKind": "radial",
        "body": [
          "#fa9aa1",
          "#bf4755",
          "#722231"
        ],
        "bodyStops": [
          0,
          0.58,
          1
        ],
        "bodyCenter": [
          0.35,
          0.3
        ],
        "labelY": 0.5
      },
      "dropper": {
        "w": 82,
        "h": 175,
        "radii": [
          12,
          12,
          26,
          26
        ],
        "bodyKind": "linear",
        "body": [
          "rgba(255,255,255,0.45)",
          "#f7f4ef",
          "rgba(120,120,120,0.35)"
        ],
        "bodyStops": [
          0,
          0.5,
          1
        ],
        "stroke": {
          "color": "rgba(60,60,60,0.24)",
          "width": 1
        },
        "labelOnLight": true,
        "labelY": 0.58,
        "cap": {
          "w": 52,
          "h": 80,
          "dy": -71,
          "radii": [
            20,
            20,
            5,
            5
          ],
          "kind": "linear",
          "fill": [
            "#262124",
            "#695b61",
            "#171214"
          ]
        }
      }
    }
  },
  "flags": {
    "cod_enabled": true,
    "stripe_enabled": true,
    "wishlist_enabled": true,
    "reviews_enabled": true,
    "shade_finder_enabled": true,
    "stores_enabled": true,
    "journal_enabled": true,
    "guest_checkout": true,
    "newsletter_enabled": true,
    "haptics": true,
    "show_style_guide": false,
    "analytics_enabled": true,
    "announce_offers": true,
    "announce_products": true,
    "skin_check_enabled": true,
    "authenticity_enabled": true
  },
  "commerce": {
    "currency": "USD",
    "symbol": "$",
    "locale": "en-US",
    "free_shipping_threshold": 60.0,
    "shipping_flat": 8.0,
    "tax_rate": 0.08,
    "max_quantity": 20
  },
  "shipping": {
    "methods": [
      {
        "key": "standard",
        "label": "Standard delivery",
        "detail": "3-5 business days",
        "available": true
      },
      {
        "key": "express",
        "label": "Express delivery",
        "detail": "1-2 business days",
        "available": false,
        "unavailable_note": "Express is not available for this destination yet."
      }
    ]
  },
  "tabs": [
    {
      "key": "index",
      "label": "Home"
    },
    {
      "key": "shop",
      "label": "Shop"
    },
    {
      "key": "shade-finder",
      "label": "Shade"
    },
    {
      "key": "wishlist",
      "label": "Saved"
    },
    {
      "key": "account",
      "label": "Account"
    }
  ],
  "nav": {
    "primary": [
      {
        "label": "Shop",
        "route": "/shop"
      },
      {
        "label": "New",
        "route": "/collections/new"
      },
      {
        "label": "Bestsellers",
        "route": "/collections/bestsellers"
      },
      {
        "label": "Shade Passport",
        "route": "/shade-passport"
      },
      {
        "label": "Our story",
        "route": "/our-story"
      },
      {
        "label": "Journal",
        "route": "/journal"
      }
    ],
    "footer": [
      {
        "title": "Shop",
        "links": [
          {
            "label": "All products",
            "route": "/shop"
          },
          {
            "label": "Face",
            "route": "/collections/face"
          },
          {
            "label": "Lips",
            "route": "/collections/lips"
          },
          {
            "label": "Eyes",
            "route": "/collections/eyes"
          },
          {
            "label": "Skin",
            "route": "/collections/skin"
          }
        ]
      },
      {
        "title": "Discover",
        "links": [
          {
            "label": "Our story",
            "route": "/our-story"
          },
          {
            "label": "Ingredients",
            "route": "/ingredients"
          },
          {
            "label": "Responsibility",
            "route": "/sustainability"
          },
          {
            "label": "Journal",
            "route": "/journal"
          },
          {
            "label": "Stockists",
            "route": "/stores"
          }
        ]
      },
      {
        "title": "Help",
        "links": [
          {
            "label": "Contact",
            "route": "/contact"
          },
          {
            "label": "FAQs",
            "route": "/faq"
          },
          {
            "label": "Shipping",
            "route": "/shipping"
          },
          {
            "label": "Returns",
            "route": "/returns"
          },
          {
            "label": "Track order",
            "route": "/account/orders"
          }
        ]
      },
      {
        "title": "Legal",
        "links": [
          {
            "label": "Privacy",
            "route": "/privacy"
          },
          {
            "label": "Terms",
            "route": "/terms"
          },
          {
            "label": "Accessibility",
            "route": "/accessibility"
          }
        ]
      }
    ]
  },
  "links": {
    "support_email": "hello@kalicosmetics.com",
    "privacy_email": "privacy@kalicosmetics.com",
    "accessibility_email": "accessibility@kalicosmetics.com",
    "social": [
      {
        "label": "Instagram",
        "url": "https://instagram.com"
      },
      {
        "label": "TikTok",
        "url": "https://tiktok.com"
      },
      {
        "label": "Pinterest",
        "url": "https://pinterest.com"
      }
    ],
    "copyright": "(c) 2026 Kali Cosmetics"
  },
  "search": {
    "placeholder": "Try 'lip colour'",
    "popular": [
      "Serum",
      "Foundation",
      "Red lip"
    ],
    "empty_title": "No results",
    "empty_body": "Try a different word, or browse the full edit."
  },
  "strings": {
    "brand_name": "Kali Cosmetics",
    "wordmark": "KALI",
    "wordmark_sub": "COSMETICS",
    "cart_title": "Your bag",
    "cart_empty_title": "Your bag is empty",
    "cart_empty_body": "Nothing saved yet. Start with the edit.",
    "cart_empty_cta": "Start shopping",
    "cart_device_note": "Your bag is saved on this device.",
    "cart_free_shipping_unlocked": "You unlocked complimentary shipping.",
    "cart_free_shipping_remaining": "{amount} away from complimentary shipping.",
    "add_to_bag": "Add to bag",
    "added_to_bag": "Added to your bag",
    "quick_add": "Quick add",
    "checkout_cta": "Checkout securely",
    "view_full_bag": "View full bag",
    "wishlist_title": "Your wishlist",
    "wishlist_empty_title": "Nothing saved yet",
    "wishlist_empty_body": "Tap the heart on anything you want to come back to.",
    "wishlist_guest_title": "Sign in to keep your edit",
    "wishlist_guest_body": "Members keep their wishlist synced across devices.",
    "orders_empty_title": "No orders yet",
    "orders_empty_body": "When you order, it will appear here.",
    "products_empty_title": "No products in this edit yet",
    "products_empty_body": "Clear your filters to see everything.",
    "clear_filters": "Clear filters",
    "error_title": "Something went wrong",
    "error_body": "We could not load this. Try again.",
    "retry": "Try again",
    "offline_title": "Offline",
    "offline_chip": "Offline - showing saved content",
    "offline_mutation_blocked": "You are offline. Reconnect to change your bag.",
    "session_expired": "Your session expired. Sign in to continue.",
    "guest_order_note": "Your confirmation was emailed to {email}. Sign in to track this order.",
    "cod_label": "Cash on delivery",
    "cod_detail": "Pay when your order arrives.",
    "card_label": "Card",
    "card_detail": "Visa, Mastercard, Amex.",
    "card_unavailable_expo_go": "Card payment needs a development build. Running in Expo Go.",
    "card_unavailable_backend": "Card payment is temporarily unavailable.",
    "confirming_payment": "Confirming your payment...",
    "order_placed": "It's yours.",
    "sign_in": "Sign in",
    "create_account": "Create an account",
    "sign_out": "Sign out",
    "forgot_password": "Forgot password?",
    "account_guest_title": "Your edit, your shades, your history.",
    "account_guest_body": "Members receive early access, faster checkout and personal shade notes.",
    "not_found_title": "This page left the party.",
    "not_found_body": "The link may be old, or the product has moved.",
    "not_found_cta": "Return home",
    "shipping_free": "Complimentary",
    "sort_label": "Sort",
    "filter_all": "All"
  },
  "payments": {
    "methods": [
      {
        "key": "cod",
        "label": "Cash on delivery"
      },
      {
        "key": "card",
        "label": "Card"
      }
    ]
  },
  "shade_finder": {
    "questions": [
      {
        "key": "sun_reaction",
        "question": "How does your skin react to the sun?",
        "options": [
          {
            "value": "burn-easily",
            "label": "I burn easily"
          },
          {
            "value": "burn-then-tan",
            "label": "I burn, then tan"
          },
          {
            "value": "tan-gradually",
            "label": "I tan gradually"
          },
          {
            "value": "tan-deeply",
            "label": "I tan deeply"
          }
        ]
      },
      {
        "key": "jewelry",
        "question": "Which jewellery makes you feel brightest?",
        "options": [
          {
            "value": "silver",
            "label": "Silver"
          },
          {
            "value": "gold",
            "label": "Gold"
          },
          {
            "value": "both",
            "label": "Both work"
          },
          {
            "value": "unsure",
            "label": "I never notice"
          }
        ]
      },
      {
        "key": "finish",
        "question": "What finish feels most like you?",
        "options": [
          {
            "value": "natural-satin",
            "label": "Natural satin"
          },
          {
            "value": "fresh-glow",
            "label": "Fresh glow"
          },
          {
            "value": "soft-matte",
            "label": "Soft matte"
          },
          {
            "value": "barely-there",
            "label": "Barely there"
          }
        ]
      }
    ],
    "eyebrow": "KALI SHADE FINDER",
    "intro": "Choose the answer that feels closest. There are no wrong ones.",
    "result_eyebrow": "YOUR KALI SHADE PROFILE",
    "restart": "Start again"
  },
  "product.perks": [
    "Free shipping $60+",
    "30-day returns",
    "Vegan formula"
  ],
  "returns": {
    "window_days": 30
  },
  "loyalty": {
    "enabled": true,
    "program_name": "Kali Circle",
    "points_per_dollar": 1,
    "redeem_step": 100,
    "redeem_value": 5.0,
    "max_redeem_ratio": 0.5,
    "referral_reward_points": 500,
    "referee_discount_percent": 15,
    "tiers": [
      {
        "key": "muse",
        "name": "Muse",
        "min_spend": 0,
        "multiplier": 1.0,
        "perks": [
          "1 point per $1",
          "Birthday gift"
        ]
      },
      {
        "key": "icon",
        "name": "Icon",
        "min_spend": 250,
        "multiplier": 1.25,
        "perks": [
          "1.25 points per $1",
          "Early access to launches"
        ]
      },
      {
        "key": "legend",
        "name": "Legend",
        "min_spend": 600,
        "multiplier": 1.5,
        "perks": [
          "1.5 points per $1",
          "Free express shipping",
          "Private shade consultations"
        ]
      }
    ],
    "earn_actions": [
      {
        "key": "signup",
        "points": 25,
        "label": "Create an account",
        "icon": "account"
      },
      {
        "key": "review",
        "points": 35,
        "label": "Write a review",
        "icon": "star"
      },
      {
        "key": "review_photo",
        "points": 50,
        "label": "Write a review with a photo",
        "icon": "camera"
      },
      {
        "key": "newsletter",
        "points": 25,
        "label": "Sign up for emails",
        "icon": "mail"
      },
      {
        "key": "big_order",
        "points": 25,
        "threshold": 100,
        "label": "Spend $100+ in one order",
        "icon": "bag"
      },
      {
        "key": "instagram",
        "points": 20,
        "label": "Follow us on Instagram",
        "icon": "instagram",
        "kind": "social"
      },
      {
        "key": "tiktok",
        "points": 20,
        "label": "Follow us on TikTok",
        "icon": "tiktok",
        "kind": "social"
      },
      {
        "key": "facebook",
        "points": 20,
        "label": "Share Kali on Facebook",
        "icon": "facebook",
        "kind": "social",
        "url": "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fkalicosmetics.com"
      }
    ]
  },
  "gift_cards": {
    "enabled": true,
    "digital": true,
    "physical": true,
    "amounts": [
      25,
      50,
      75,
      100,
      150
    ],
    "custom": true,
    "min": 10,
    "max": 500,
    "physical_ships_free": true,
    "expires_months": null,
    "image_url": "/media/brand/kali-mark.png",
    "headline": "The Kali gift card",
    "description": "Let them choose their shade. Sent by email in minutes, or as a printed card in the post."
  },
  "membership": {
    "enabled": true,
    "name": "Kali Circle VIP",
    "price": 49,
    "period_days": 365,
    "discount_percent": 10,
    "free_shipping": true,
    "points_multiplier": 2.0,
    "tagline": "Ten percent off every order, free shipping and double points, all year.",
    "perks": [
      "10% off every order",
      "Free shipping on every order",
      "Double Kali Circle points",
      "Early access to launches",
      "A birthday gift from us"
    ]
  },
  "ai_tryon": {
    "enabled": true,
    "require_login": true,
    "daily_limit": 5,
    "guest_daily_limit": 2,
    "keep_days": 7,
    "model_id": "28aeddf8-bd19-4803-80fc-79602d1a9989",
    "prompts": {
      "bag": "The woman from the first image carrying the handbag from the second image, held naturally on her shoulder or in her hand.",
      "necklace": "The woman from the first image wearing the necklace from the second image around her neck.",
      "earrings": "The woman from the first image wearing the earrings from the second image in her ears.",
      "ring": "The person from the first image wearing the ring from the second image on a finger of the visible hand.",
      "bracelet": "The person from the first image wearing the bracelet or bangles from the second image on the wrist.",
      "anklet": "The person from the first image wearing the anklet from the second image around the ankle.",
      "headpiece": "The woman from the first image wearing the hair jewellery from the second image on her head, placed as it is traditionally worn.",
      "jewellery_set": "The woman from the first image wearing the complete jewellery set from the second image: every piece in its place."
    },
    "prompt_suffix": "Keep her face, expression, hair, skin tone, body, pose, clothing, background and lighting exactly as in the first image. The {item} must match the second image exactly in design, colour, material and proportions, at a realistic size. Photorealistic, natural shadows and reflections, no other changes, no added text.",
    "tips": {
      "bag": "A photo of you standing, from the knees up, works best.",
      "necklace": "A clear photo of your face and neck, with your neckline visible.",
      "earrings": "A clear photo of your face with your ears visible (hair tucked back).",
      "ring": "A close photo of your hand, fingers relaxed and well lit.",
      "bracelet": "A close photo of your wrist and hand.",
      "anklet": "A photo of your foot and ankle.",
      "headpiece": "A clear photo of your face and hairline.",
      "jewellery_set": "A clear photo of your face, neck and shoulders, with your ears visible."
    }
  },
  "skin_check": {
    "categories": [
      "Skin",
      "Skincare",
      "Skin care"
    ]
  },
  "marketing": {
    "meta_pixel_id": "",
    "tiktok_pixel_id": "",
    "require_consent": false,
    "server_events": true,
    "meta_test_event_code": "",
    "tiktok_test_event_code": ""
  },
  "whatsapp": {
    "enabled": true,
    "number": "",
    "prefill": "Hi Kali! I have a question.",
    "product_prefill": "Hi Kali! I have a question about {product}: {url}",
    "advisor": true,
    "daily_reply_limit": 40,
    "welcome": "Hi, this is Kali Cosmetics. Ask me about products, shades or your order, or pick an option. Reply STOP at any time to stop messages.",
    "handoff": "Thanks. Someone from our team will reply here as soon as they can.",
    "order_updates": true,
    "templates": {
      "confirmed": "order_confirmed",
      "shipped": "order_shipped",
      "delivered": "order_delivered"
    },
    "template_language": "en",
    "default_country_code": ""
  },
  "authenticity": {
    "suspicious_after": 5
  },
  "minis": {
    "enabled": true,
    "credit_days": 60,
    "code_prefix": "FULL"
  },
  "cart_recovery": {
    "enabled": true,
    "first_delay_hours": 2,
    "second_delay_hours": 24,
    "max_reminders": 2,
    "second_discount_percent": 10
  },
  "i18n": {
    "default_locale": "en",
    "locales": [
      {
        "code": "en",
        "label": "English",
        "dir": "ltr"
      },
      {
        "code": "fr",
        "label": "Fran\u00e7ais",
        "dir": "ltr"
      },
      {
        "code": "ar",
        "label": "\u0627\u0644\u0639\u0631\u0628\u064a\u0629",
        "dir": "rtl"
      }
    ]
  },
  "currency": {
    "base": "USD",
    "currencies": [
      {
        "code": "USD",
        "symbol": "$",
        "rate": 1.0,
        "locale": "en-US"
      },
      {
        "code": "EUR",
        "symbol": "\u20ac",
        "rate": 0.92,
        "locale": "fr-FR"
      },
      {
        "code": "GBP",
        "symbol": "\u00a3",
        "rate": 0.79,
        "locale": "en-GB"
      },
      {
        "code": "AED",
        "symbol": "AED",
        "rate": 3.67,
        "locale": "ar-AE"
      },
      {
        "code": "PKR",
        "symbol": "Rs",
        "rate": 278.0,
        "locale": "en-PK"
      }
    ]
  },
  "home.rails": [
    {
      "key": "edit",
      "eyebrow": "THE EDIT",
      "title": "Kali essentials",
      "route": "/shop",
      "source": "featured",
      "limit": 8
    },
    {
      "key": "new",
      "eyebrow": "JUST LANDED",
      "title": "Fresh from Kali",
      "route": "/collections/new",
      "source": "new",
      "limit": 8
    },
    {
      "key": "best",
      "eyebrow": "MOST WANTED",
      "title": "Bestsellers",
      "route": "/collections/bestsellers",
      "source": "bestsellers",
      "limit": 8
    }
  ],
  "version": {
    "min_supported": "1.0.0",
    "latest": "1.0.0",
    "update_url": "",
    "force": false
  },
  "content.version": 1
};
