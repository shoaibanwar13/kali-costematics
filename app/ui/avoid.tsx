"use client";

import Link from "next/link";
import { api, type AvoidConflict, type AvoidGroup } from "../lib/api";
import { useApi, useStore } from "../lib/store";

/** The avoid groups offered by the API (fragrance, silicones, …), cached for the session. */
export function useAvoidGroups() {
  return useApi<AvoidGroup[]>("beauty:avoid-groups", () => api.avoidGroups());
}

/** "Fragrance, Silicones" for a list of keys, falling back to a readable key while labels load. */
export function useAvoidLabels(keys: string[]): string[] {
  const groups = useAvoidGroups();
  return keys.map((key) => groups.data?.find((group) => group.key === key)?.label ?? key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
}

function joinLabels(labels: string[], and = "and"): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} ${and} ${labels[labels.length - 1]}`;
}

/** "Hiding products with: Fragrance, Silicones · Show all", shown above catalog results while an avoid list is set. */
export function AvoidNotice() {
  const { avoidList, avoidPaused, setAvoidPaused, t } = useStore();
  const labels = useAvoidLabels(avoidList);
  if (!avoidList.length) return null;
  return (
    <div className={avoidPaused ? "avoid-notice avoid-notice--paused" : "avoid-notice"} role="status">
      {avoidPaused ? (
        <p>
          {t("avoid_showing", { labels: labels.join(", ") })}{" "}
          <button className="text-link" onClick={() => setAvoidPaused(false)}>
            {t("avoid_hide_again")}
          </button>
        </p>
      ) : (
        <p>
          <span>{t("avoid_hiding", { labels: labels.join(", ") })}</span> ·{" "}
          <button className="text-link" onClick={() => setAvoidPaused(true)}>
            {t("avoid_show_all")}
          </button>
        </p>
      )}
      <Link className="avoid-notice__edit" href="/shade-passport#preferences">
        {t("avoid_edit_list")}
      </Link>
    </div>
  );
}

/** The same control inside the filter panel. */
export function AvoidFacet() {
  const { avoidList, avoidPaused, setAvoidPaused, t, label } = useStore();
  const labels = useAvoidLabels(avoidList);
  if (!avoidList.length) {
    return (
      <div className="facet facet--avoid">
        <p className="facet__legend">{t("avoid_title")}</p>
        <p className="facet__hint">
          {t("avoid_empty_before")} <Link href="/shade-passport#preferences">{label("Shade Passport")}</Link> {t("avoid_empty_after")}
        </p>
      </div>
    );
  }
  return (
    <fieldset className="facet facet--avoid">
      <legend>{t("avoid_title")}</legend>
      <label>
        <input type="checkbox" checked={!avoidPaused} onChange={(event) => setAvoidPaused(!event.target.checked)} />
        <span>{t("avoid_hide_with", { labels: labels.join(", ") })}</span>
      </label>
      <Link className="facet__hint" href="/shade-passport#preferences">
        {t("avoid_edit")}
      </Link>
    </fieldset>
  );
}

/** Product page warning: "Contains Parfum, which you avoid". */
export function AvoidWarning({ conflicts }: { conflicts: AvoidConflict[] }) {
  const { t } = useStore();
  if (!conflicts.length) return null;
  return (
    <div className="avoid-warning" role="note" aria-label={t("avoid_label")}>
      <b>{t("avoid_heads_up")}</b>
      <ul>
        {conflicts.map((conflict) => (
          <li key={conflict.key}>{t("avoid_contains", { items: joinLabels(conflict.ingredients, t("avoid_and")), group: conflict.label.toLowerCase() })}</li>
        ))}
      </ul>
      <Link href="/shade-passport#preferences">{t("avoid_edit")}</Link>
    </div>
  );
}
