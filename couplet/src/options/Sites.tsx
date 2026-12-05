import { useEffect, useState, type ReactNode } from "react";
import { allExperts } from "../core/experts";
import { languageName, languages } from "../core/languages";
import {
  AUTO_EXPERT,
  allEngines,
  isAi,
  matchesAny,
  siteKey,
  type EngineId,
  type Mode,
  type Settings,
  type SiteRule,
} from "../core/settings";
import { Icon } from "../icons";
import { engineName, expertName } from "../strings";
import {
  Chevron,
  ExpertIcon,
  Menu,
  ServiceIcon,
  serviceReady,
  textarea,
  type MenuItem,
} from "../ui";
import { Expander } from "./Ai";
import {
  link,
  panel,
  PageHead,
  PanelTitle,
  smallBtn,
  type PageProps,
} from "./parts";

/** A textarea that saves when it loses focus, so typing a new line isn't undone by the save. */
export function LinesField({
  value,
  onSave,
  label,
  rows = 4,
}: {
  value: string;
  onSave: (v: string) => void;
  label: string;
  rows?: number;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <textarea
      className={textarea}
      rows={rows}
      spellCheck={false}
      value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onSave(text)}
    />
  );
}

type Rule = "default" | "always" | "never";

/** A pattern (*.example.com, example.com/docs, https://…) rather than a plain site: only always/never apply to it. */
const isPattern = (site: string) => /[*/:]/.test(site);

/** What the search box holds as an address to test, if it looks like one. */
function asUrl(q: string): string | null {
  const v = q.trim();
  if (!v || /\s/.test(v) || !/\./.test(v)) return null;
  const url = /^[a-z]+:\/\//i.test(v) ? v : `https://${v}`;
  try {
    new URL(url);
    return url;
  } catch {
    return null;
  }
}

export function Sites({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const [query, setQuery] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  // Every site that has a choice of its own, in the order it was first given one; new ones stay until they get one.
  const sites = [
    ...new Set([
      ...s.alwaysSites,
      ...s.neverSites,
      ...Object.keys(s.modeSites),
      ...Object.keys(s.serviceSites),
      ...Object.keys(s.expertSites),
      ...added,
    ]),
  ];
  const q = query.trim().toLowerCase();
  const url = asUrl(q);
  const shown = !q
    ? sites
    : sites.filter(
        (x) => x.includes(q) || (url !== null && matchesAny(url, [x])),
      );

  const ruleOf = (site: string): Rule =>
    s.neverSites.includes(site)
      ? "never"
      : s.alwaysSites.includes(site)
        ? "always"
        : "default";
  const setRule = (site: string, rule: Rule) =>
    set({
      alwaysSites:
        rule === "always"
          ? [...s.alwaysSites.filter((x) => x !== site), site]
          : s.alwaysSites.filter((x) => x !== site),
      neverSites:
        rule === "never"
          ? [...s.neverSites.filter((x) => x !== site), site]
          : s.neverSites.filter((x) => x !== site),
    });
  /** Sets or (with "") clears one site's entry in a per-site map. */
  const keyed = <V,>(map: Record<string, V>, site: string, v: V | "") => {
    const next = { ...map };
    if (v === "") delete next[site];
    else next[site] = v;
    return next;
  };
  const remove = (site: string) => {
    setAdded(added.filter((x) => x !== site));
    set({
      alwaysSites: s.alwaysSites.filter((x) => x !== site),
      neverSites: s.neverSites.filter((x) => x !== site),
      modeSites: keyed(s.modeSites, site, ""),
      serviceSites: keyed(s.serviceSites, site, ""),
      expertSites: keyed(s.expertSites, site, ""),
    });
  };
  const add = (raw: string) => {
    const v = raw.trim().toLowerCase();
    setAdding(false);
    if (!v) return;
    // A pasted address becomes its site; a pattern stays as typed.
    const site =
      /^[a-z]+:\/\//.test(v) && !v.replace(/^[a-z]+:\/\//, "").includes("/")
        ? siteKey(v)
        : v.replace(/^www\./, "");
    if (site && !sites.includes(site)) setAdded([...added, site]);
    setQuery("");
  };

  const verdict =
    url &&
    (matchesAny(url, s.neverSites)
      ? t.o.testNever
      : matchesAny(url, s.alwaysSites)
        ? t.o.testAlways
        : s.autoLanguages.length
          ? t.o.testLanguage
          : t.o.testManual);

  return (
    <>
      <PageHead title={t.nav.sites} />

      <section className={panel}>
        <label className="flex h-[38px] items-center gap-2 px-3.5 text-[12.5px]">
          <Icon name="search" size={14} className="text-[var(--faint)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.o.searchSites}
            aria-label={t.o.searchSites}
            spellCheck={false}
            className="ghost-input ml-0 flex-1 font-mono text-[12px]"
          />
        </label>
        {verdict && (
          <div className="-mt-1.5 truncate pb-2 pl-[36px] pr-3.5 text-[11.5px] text-[var(--muted)]">
            → <span className="text-[var(--foreground)]">{verdict}</span>
            {verdict === t.o.testLanguage && (
              <span className="text-[var(--faint)]">
                {" "}
                ·{" "}
                {s.autoLanguages.map((l) => languageName(l, t.lang)).join(", ")}
              </span>
            )}
          </div>
        )}
        {shown.length > 0 && (
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="text-left text-[11px] text-[var(--faint)]">
                <th className="border-t border-[var(--line)] px-2 pt-2 pb-1 pl-3.5 font-normal">
                  {t.o.colSite}
                </th>
                <th className="w-[96px] border-t border-[var(--line)] px-2 pt-2 pb-1 font-normal">
                  {t.o.colTranslate}
                </th>
                <th className="w-[108px] border-t border-[var(--line)] px-2 pt-2 pb-1 font-normal">
                  {t.o.colShow}
                </th>
                <th className="w-[132px] border-t border-[var(--line)] px-2 pt-2 pb-1 font-normal">
                  {t.o.colService}
                </th>
                <th className="w-[124px] border-t border-[var(--line)] px-2 pt-2 pb-1 font-normal">
                  {t.o.colExpert}
                </th>
                <th className="w-[30px] border-t border-[var(--line)] pr-3.5" />
              </tr>
            </thead>
            <tbody>
              {shown.map((site) => {
                const rule = ruleOf(site);
                const off = rule === "never";
                const plain = !isPattern(site);
                const service = s.serviceSites[site] ?? "";
                const engine = service || s.engines.page;
                const expert = s.expertSites[site] ?? "";
                return (
                  <tr
                    key={site}
                    className="h-8 border-t border-[var(--line)] hover:bg-[var(--hover)]"
                  >
                    <td
                      className="max-w-0 truncate px-2 pl-3.5 font-mono text-[12px]"
                      title={site}
                    >
                      {site}
                    </td>
                    <td className="px-2">
                      <Pick
                        label={t.o.colTranslate}
                        value={rule}
                        quiet={rule === "default"}
                        text={rule === "default" ? t.o.dflt : t.o[rule]}
                        items={(["default", "always", "never"] as const).map(
                          (r) => ({
                            id: r,
                            label: r === "default" ? t.o.dflt : t.o[r],
                            checked: r === rule,
                          }),
                        )}
                        onPick={(r) => setRule(site, r as Rule)}
                      />
                    </td>
                    {off || !plain ? (
                      <td colSpan={3} className="px-2 text-[var(--faint)]">
                        —
                      </td>
                    ) : (
                      <>
                        <td className="px-2">
                          <Pick
                            label={t.o.colShow}
                            value={s.modeSites[site] ?? ""}
                            quiet={!s.modeSites[site]}
                            text={
                              s.modeSites[site]
                                ? t.modes[s.modeSites[site]]
                                : t.o.dflt
                            }
                            items={[
                              {
                                id: "",
                                label: `${t.o.dflt} · ${t.modes[s.mode]}`,
                                checked: !s.modeSites[site],
                              },
                              { sep: true },
                              ...(["bilingual", "translation"] as const).map(
                                (m) => ({
                                  id: m,
                                  label: t.modes[m],
                                  checked: s.modeSites[site] === m,
                                }),
                              ),
                            ]}
                            onPick={(m) =>
                              set({
                                modeSites: keyed(
                                  s.modeSites,
                                  site,
                                  m as Mode | "",
                                ),
                              })
                            }
                          />
                        </td>
                        <td className="px-2">
                          <Pick
                            label={t.o.colService}
                            value={service}
                            quiet={!service}
                            text={
                              service ? engineName(s, t, service) : t.o.dflt
                            }
                            icon={
                              service ? (
                                <ServiceIcon
                                  s={s}
                                  engine={service}
                                  off={!serviceReady(s, service)}
                                />
                              ) : undefined
                            }
                            width={220}
                            items={[
                              {
                                id: "",
                                label: `${t.o.dflt} · ${engineName(s, t, s.engines.page)}`,
                                checked: !service,
                              },
                              { sep: true },
                              ...allEngines(s.config).map((e) => ({
                                id: e,
                                label: engineName(s, t, e),
                                icon: (
                                  <ServiceIcon
                                    s={s}
                                    engine={e}
                                    off={!serviceReady(s, e)}
                                  />
                                ),
                                side: serviceReady(s, e)
                                  ? undefined
                                  : t.o.noKey,
                                dim: !serviceReady(s, e),
                                checked: e === service,
                              })),
                            ]}
                            onPick={(e) =>
                              set({
                                serviceSites: keyed(
                                  s.serviceSites,
                                  site,
                                  e as EngineId | "",
                                ),
                              })
                            }
                          />
                        </td>
                        <td className="px-2">
                          {isAi(engine) ? (
                            <Pick
                              label={t.o.colExpert}
                              value={expert}
                              quiet={!expert}
                              text={
                                expert ? expertName(s, t, expert) : t.o.dflt
                              }
                              icon={
                                expert ? (
                                  <ExpertIcon s={s} id={expert} small />
                                ) : undefined
                              }
                              width={200}
                              items={[
                                {
                                  id: "",
                                  label: `${t.o.dflt} · ${expertName(s, t, s.ai.expert)}`,
                                  checked: !expert,
                                },
                                { sep: true },
                                ...[
                                  AUTO_EXPERT,
                                  ...allExperts(s).map((x) => x.id),
                                ].map((id) => ({
                                  id,
                                  label: expertName(s, t, id),
                                  icon: <ExpertIcon s={s} id={id} small />,
                                  checked: id === expert,
                                })),
                              ]}
                              onPick={(id) =>
                                set({
                                  expertSites: keyed(s.expertSites, site, id),
                                })
                              }
                            />
                          ) : (
                            <span
                              className="text-[var(--faint)]"
                              title={t.o.aiOnly}
                            >
                              —
                            </span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="pr-3.5 text-right">
                      <button
                        type="button"
                        aria-label={`${t.remove} ${site}`}
                        onClick={() => remove(site)}
                        className="text-[13px] text-[var(--faint)] hover:text-[var(--foreground)]"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div className="flex h-[34px] items-center gap-3 border-t border-[var(--line)] px-3.5 text-[12.5px]">
          {adding ? (
            <input
              autoFocus
              spellCheck={false}
              placeholder={t.o.addSitePrompt}
              aria-label={t.o.addSitePrompt}
              defaultValue={url ? siteKey(url) : q}
              className="ghost-input ml-0 max-w-[380px] font-mono text-[12px]"
              onKeyDown={(e) => {
                if (e.key === "Enter") add(e.currentTarget.value);
                if (e.key === "Escape") setAdding(false);
              }}
              onBlur={(e) => add(e.currentTarget.value)}
            />
          ) : (
            <button
              type="button"
              className="hover:text-[var(--accent)]"
              onClick={() => setAdding(true)}
            >
              {t.o.addSite}
            </button>
          )}
          <span className="ml-auto text-[11px] text-[var(--faint)]">
            {t.o.blankDefault}
          </span>
        </div>
      </section>

      <section className={panel}>
        <PanelTitle>
          {t.o.byLanguage}
          <span>· {t.o.autoLangsNote}</span>
        </PanelTitle>
        <div className="flex flex-wrap items-center gap-1.5 px-3.5 pt-1 pb-3">
          {s.autoLanguages.map((l) => (
            <span
              key={l}
              className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[var(--well)] pr-1.5 pl-2.5 text-[12px]"
            >
              {languageName(l, t.lang)}
              <button
                type="button"
                aria-label={`${t.remove} ${languageName(l, t.lang)}`}
                className="text-[var(--faint)] hover:text-[var(--foreground)]"
                onClick={() =>
                  set({ autoLanguages: s.autoLanguages.filter((x) => x !== l) })
                }
              >
                ×
              </button>
            </span>
          ))}
          <select
            aria-label={t.o.addLang}
            value=""
            onChange={(e) =>
              e.target.value &&
              set({ autoLanguages: [...s.autoLanguages, e.target.value] })
            }
            className="ghost-select ml-0 h-6 rounded-full border-dashed !border-[var(--line)] pl-2.5 text-[12px] text-[var(--muted)] [field-sizing:content]"
          >
            <option value="">{t.o.addLang}</option>
            {languages
              .filter(
                (l) => l.code !== s.target && !s.autoLanguages.includes(l.code),
              )
              .map((l) => (
                <option key={l.code} value={l.code}>
                  {l[t.lang]}
                </option>
              ))}
          </select>
        </div>
      </section>

      <section className={panel}>
        <Expander
          id="rules"
          open={open}
          toggle={(id) => setOpen(open === id ? null : id)}
          label={t.rules}
          note={t.o.sitesAdvancedNote}
          side={
            s.rules.length ? (
              <span className="text-[11.5px] text-[var(--muted)]">
                {s.rules.length}
              </span>
            ) : undefined
          }
        >
          <Rules s={s} save={save} t={t} />
        </Expander>
        <Expander
          id="css"
          open={open}
          toggle={(id) => setOpen(open === id ? null : id)}
          label={t.customCss}
          note={t.customCssNote}
          side={
            s.css.trim() ? (
              <span className="text-[11.5px] text-[var(--muted)]">
                {t.o.on}
              </span>
            ) : undefined
          }
        >
          <LinesField
            label={t.customCss}
            value={s.css}
            onSave={(css) => set({ css })}
          />
        </Expander>
      </section>
    </>
  );
}

/** A value in a table cell that opens a menu of choices; grey when it is the default. */
function Pick({
  label,
  text,
  icon,
  quiet,
  items,
  onPick,
  width = 168,
}: {
  label: string;
  value: string;
  text: ReactNode;
  icon?: ReactNode;
  quiet: boolean;
  items: MenuItem[];
  onPick: (id: string) => void;
  width?: number;
}) {
  return (
    <Menu
      label={label}
      items={items}
      onPick={onPick}
      align="left"
      width={width}
      className="max-w-full"
      button={
        <span
          className={`inline-flex min-w-0 items-center gap-1.5 ${quiet ? "text-[var(--faint)]" : ""}`}
        >
          {icon}
          <span className="truncate">{text}</span>
          <Chevron />
        </span>
      }
    />
  );
}

/** The selectors for sites where Couplet picks the wrong text. */
function Rules({ s, save, t }: PageProps) {
  const setRule = (id: string, patch: Partial<SiteRule>) =>
    save({
      ...s,
      rules: s.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  const fields = [
    ["match", t.ruleMatch],
    ["include", t.ruleInclude],
    ["exclude", t.ruleExclude],
    ["css", t.ruleCss],
  ] as const;
  return (
    <div className="flex flex-col gap-2.5 pt-1">
      <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
        {t.rulesNote}
      </p>
      {s.rules.map((r) => (
        <div
          key={r.id}
          className="grid gap-2 rounded-[10px] bg-[var(--card)] p-3 shadow-[inset_0_0_0_1px_var(--line)] sm:grid-cols-2"
        >
          {fields.map(([k, name]) => (
            <label
              key={k}
              className="flex flex-col gap-1 text-[11px] text-[var(--faint)]"
            >
              {name}
              <LinesField
                label={name}
                rows={2}
                value={r[k]}
                onSave={(v) => setRule(r.id, { [k]: v })}
              />
            </label>
          ))}
          <button
            type="button"
            className={`${link} justify-self-start`}
            onClick={() =>
              save({ ...s, rules: s.rules.filter((x) => x.id !== r.id) })
            }
          >
            {t.remove}
          </button>
        </div>
      ))}
      <button
        type="button"
        className={`${smallBtn} self-start`}
        onClick={() =>
          save({
            ...s,
            rules: [
              ...s.rules,
              {
                id: Math.random().toString(36).slice(2, 9),
                match: "",
                include: "",
                exclude: "",
                css: "",
              },
            ],
          })
        }
      >
        + {t.addRule}
      </button>
    </div>
  );
}
