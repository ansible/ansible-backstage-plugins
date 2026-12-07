# UI decision tree for Portal plugins on RHDH 2.1+

> **Status:** Draft for review — all sections written **Scope:** When to
> configure, reuse, compose, or build UI in the Automation Portal on RHDH 2.1+
> with the Backstage new frontend system (NFS) **Program:** Portal BUI adoption
> **Audience:** Plugin developers, UX, and engineering leadership (each term is
> defined for code readers and for product readers)

This document is the shared reference for one question: _we need some UI — what
is the smallest thing we can do?_ It starts with the framings people disagree
about before they disagree about solutions: the three things "RHDH" means, the
shelf we work from, and the words we use for what is on it. "It's just a
blueprint" is the canonical example, a true statement about one layer of the
stack and a silent statement about another.

## How to read this

Every term below has a one-line definition, then up to three bullets:

- `Code:` — the construct a developer would type;
- `In RHDH:` — what the same thing looks like to someone who uses or funds the
  product, with no code involved;
- `Store:` — where it sits in the hardware store described in section 0, for a
  reader who knows RHDH as a user rather than as a codebase.

Sections A to D carry all three bullets. Sections E to G omit `Store:`, because
those terms are about how we decide and talk, not about things on a shelf.

Provenance is stated once per section: _upstream_ (Backstage), _RHDH_ (Red Hat
Developer Hub), or _program_ (our own vocabulary, with no construct behind it).
Where a term differs from its section, a tag follows the name, for example
**Surface** _(program)_. A qualifier may follow the provenance: _(program +
scan)_ marks a term the drift check can detect in source. Program terms are the
dangerous ones: they sound technical and are not.

A term is defined once, in section 1. Sections 2 onward use only those terms;
when a new one is needed, it is added to section 1 first. If a sentence in this
document needs a word that is not defined below, the sentence is wrong, not the
vocabulary. Terms recorded in section 1.G are not defined and cannot be used
until they move into sections A to F. Metaphors count as terms: a coined word
such as a ladder or a rung is either defined in section 1 or replaced with plain
language.

The rule applies to the word used on its own. A blueprint's own name, such as
`PageBlueprint` or `EntityContentBlueprint`, is a proper name and is used bare.

All examples are drawn from shipped RHDH and Backstage code, verified against
`redhat-developer/rhdh@0ebef90` and `backstage/backstage@d8ca292`.

## 0. Three things called RHDH

RHDH is used to mean three different things, and most arguments about UI begin
by confusing them.

- **The product** — what Red Hat ships, supports and upgrades. Not negotiable.
- **The constructs** — plugins, blueprints, primitives, extension points and
  host services. These are domain-neutral: Catalog does not care whether an
  entity is a Component, a playbook project or an execution environment.
- **The default composition** — which pages exist, what they are titled, what
  order the navigation is in, and what the Home page shows. This is a reference,
  not a specification.

The default composition is evidence of what the constructs can do, not a
statement about who they are for. Adopt the constructs; compose your own
experience.

That is the ambition for the Automation Portal: a composition of RHDH
constructs, not a fork of RHDH.

**The hardware store.** Think of RHDH as a hardware store with a specific set of
things on the shelf. Some of it is loose tools and materials: primitives,
blueprints, extension points, host services. Some of it is already assembled:
the Catalog page, the global header, the Software Templates route. Buying the
assembled thing is the cheapest item in the store. Composing a project the store
has never sold is the usual answer when nothing assembled fits, and it costs
more than buying what already exists. That shelf is the initial limit.

As of RHDH 2.1 — the versions Appendix C pins — the shelf includes the new
frontend system, `@backstage/ui` and the RHDH theme. Legacy mount-point
configuration is still on it, but it is being retired rather than extended.

The Automation Portal is that shelf put to work for automation content. Section
1 lists what is on the shelf, construct by construct, with the store's
counterpart beside each one.

What you should not do is go to a different store: a second design system beside
the platform's, or a separate app that only looks like RHDH. If a tool is
genuinely missing, order it from the right place — Backstage upstream, the RHDH
product stream, or the Automation portal — and use the closest available item
until it arrives. If you must fabricate a part, say in one sentence why, and
offer the design back to the store so nobody fabricates it twice.

For a third-party plugin author this is the exchange being offered: use the
platform's materials and you inherit the platform's maintenance; bring your own
and you own them for as long as your plugin ships.

The metaphor stops here. "Store" and "shelf" are not terms in this document;
they only help place the real terms, which begin in section 1.

## 1. Vocabulary

Groups A to D name constructs. Groups E and F name terms this document uses to
decide, and to keep apart from things that only sound like UI. Group G holds
words still waiting for a definition.

One construct causes more misunderstanding than any other. An **extension
blueprint** is defined below in `A` as a typed factory that produces an
extension: it registers a UI contribution in the extension tree and decides
nothing about how that contribution renders. Everything else in this document
follows from that. "It's just a blueprint" is a claim about the architecture
axis only (`2.1`), and says nothing about the surface axis, where the same
contribution can be stock, composed, overridden or bespoke.

### A. Composition — the parts list

The app is assembled from features; features are assembled from extensions;
extensions are produced from blueprints. Everything in this section is
**upstream**.

**App instance** — the whole assembled product.

- `Code:` `createApp({ features: [...] })` in `packages/app/src/App.tsx`.
- `In RHDH:` the screen you land on when you open the Developer Hub URL.
- `Store:` the finished project, assembled and standing in the room.

**Feature** — one installable box in the product.

- `Code:` entries in the `features:` array — `catalogPlugin`, `searchPlugin`,
  `homePagePlugin`.
- `In RHDH:` Catalog, Search, Home, Settings — each could be absent from a given
  deployment.
- `Store:` a boxed kit on the shelf: take the whole box or leave it.

**Plugin** — a feature that owns its identity and pages.

- `Code:` `createFrontendPlugin({ pluginId: 'scaffolder', extensions: [...] })`.
- `In RHDH:` the thing that owns "Software Templates" and everything under it.
- `Store:` a boxed kit that comes with its own aisle and its own signage.

**Module** — a feature that adds to someone else's plugin.

- `Code:` `createFrontendModule(...)`; for example `catalogCreatedAtModule`.
- `In RHDH:` the "Created At" column appearing in the catalog table, added
  without owning Catalog.
- `Store:` an add-on pack that fits a kit you already bought.

**Feature override** — the supported way to change someone else's feature.

- `Code:`
  `scaffolderPlugin.withOverrides({ title: 'Self-service', extensions: [scaffolderPage] })`;
  `catalogImportBase.withOverrides({ title: '', icon: false })`.
- `In RHDH:` the Create page is titled "Self-service", and "Import Git" is
  hidden from the sidebar — both shipped, neither forked.
- `Store:` a reprinted label for a kit, applied before it reaches you.

**Extension** — the smallest thing the app wires up.

- `Code:` an object with an ID, inputs and output; `page:scaffolder`,
  `sub-page:scaffolder/templates`.
- `In RHDH:` the "Templates" tab and the "Tasks" tab are two separate extensions
  inside Software Templates.
- `Store:` one part, already fitted into the assembly.

**Extension blueprint** — a typed template for making an extension; it carries a
contract and defaults, and no visuals. It registers a contribution; it does not
render it.

- `Code:` `PageBlueprint.makeWithOverrides({ inputs, factory })`,
  `SubPageBlueprint.make({...})`.
- `In RHDH:` the Self-service page is the stock page re-declared with a new
  title — the blueprint turns that into a twenty-line change instead of a fork.
- `Store:` the mould a part is cast from, a shape rather than a part.

**Extension data ref** — the labelled item an extension hands to its parent.

- `Code:` `FormFieldBlueprint.dataRefs.formFieldLoader`.
- `In RHDH:` why a newly added template field type appears in every template
  form without anyone editing those forms.
- `Store:` the standard thread that lets two parts screw together.

**Extension input / extension point** — a named attachment point a parent offers
for others to fill; commonly called a slot.

- `Code:` `createExtensionInput([...], { singleton: true, optional: true })`.
- `In RHDH:` how a plugin can add template filtering to the stock templates page
  without owning that page.
- `Store:` an empty socket on a part, sized to take an accessory.

**Route ref** — a bookmark to a page that survives the page moving.

- `Code:` `createRouteRef({ aliasFor: 'scaffolder.root' })`.
- `In RHDH:` links to "Create" from other pages keep working after RHDH
  re-declares the page.
- `Store:` the address label on a box, so moving the box does not lose it.

**Config schema** — knobs an administrator can turn without code.

- `Code:` `configSchema` with zod; the operator side is `app.extensions`
  entries.
- `In RHDH:` disabling a page, reordering the sidebar, or changing a title
  through configuration alone.
- `Store:` the label that says what the item is and how much of it you may take.

**Utility API** — a service supplied the same way as UI.

- `Code:` `ApiBlueprint`; `rhdhApisModule` (storage), `translationsApiModule`.
- `In RHDH:` your dark-mode preference and language choice persist across
  sessions.
- `Store:` water and power, supplied through the same wall as the shelves.

**Feature discovery and dynamic loading** — the app finding what is installed.

- `Code:` `app.packages: all`; `dynamicFrontendFeaturesLoader()`.
- `In RHDH:` adding a plugin to the configuration and seeing it appear after
  restart, with no new image.
- `Store:` the stock list, read when the store opens.

**Installed vs registered** — installed means the package is present in the
build or image; registered means the app has actually mounted its extensions.

- `Code:` installed is a dependency; registered is an entry in `features: []`,
  or a match through `app.packages` or `app.extensions`.
- `In RHDH:` a plugin can be in the image and still be absent from the sidebar
  until it is enabled in configuration.
- `Store:` in the stockroom versus out on the shelf.

**Wiring** — the configuration that makes an installed extension reachable.

- `Code:` entries in `features: []`, `app.packages`, or `app.extensions`.
- `In RHDH:` enabling a plugin in configuration so its page appears in the
  sidebar.

### B. Delivery — how parts reach the customer

Same constructs, different packaging, hosting and ownership. Everything in this
section is **RHDH**, except where a term is marked otherwise.

**Stream** _(program)_ — which of three supply lines a construct comes from. The
name matters in filing instructions, where "upstream" on its own is ambiguous.

- `Code:` the package scope names the stream: `@backstage/*`,
  `@red-hat-developer-hub/*` or `@ansible/*`.
- `In RHDH:` RHDH consumes all three; only the second is Red Hat's own code.
- `Store:` which supplier the part came from, which decides who accepts a
  return.

| Stream              | Package scope              | What it contains                                            |
| ------------------- | -------------------------- | ----------------------------------------------------------- |
| Backstage upstream  | `@backstage/*`             | community primitives and core blueprints                    |
| RHDH product stream | `@red-hat-developer-hub/*` | `rhdh` and `rhdh-plugins`: the distribution and its plugins |
| Automation portal   | `@ansible/*`               | the portal's host wiring and plugins                        |

**Authorship** _(program)_ — who wrote the code that declares an extension. It
is a separate question from who ships it and who composes the app, and only
authorship determines where a fix can be filed.

- `Code:` the package scope names the stream, as above. Only the stream that
  authors the code can accept a fix.
- `In RHDH:` RHDH ships `@backstage/plugin-scaffolder` but does not author it;
  it ships the global header, which it does author.
- `Store:` the maker's stamp on the part, which decides who honours the
  warranty.

| Question         | Values                                                                | What it decides                   |
| ---------------- | --------------------------------------------------------------------- | --------------------------------- |
| Who ships it?    | the RHDH image, or a dynamic plugin                                   | how it is updated                 |
| Who authors it?  | Backstage upstream, the RHDH product stream, or the Automation portal | which repository an issue goes to |
| Who composes it? | the RHDH host app, or a portal app                                    | who can override it               |

**RHDH host app** — Red Hat's own assembled app.

- `Code:` `packages/app` in `redhat-developer/rhdh`.
- `In RHDH:` the product as installed via the Operator or Helm chart.
- `Store:` the store's own showroom, laid out by the staff.

**Dynamic plugin** — a plugin packaged for download rather than compiled in.

- `Code:` a plugin image plus a `dynamic-plugins.yaml` entry, loaded by the
  dynamic feature loader.
- `In RHDH:` the plugins a customer adds after installation; same UI, delivered
  differently.
- `Store:` a part delivered after the store was built.

**How RHDH 2.1 attaches UI** _(RHDH)_ — the construct set behind "2.1 and later
attach new UI through the new frontend system". A package exports a plugin or a
module from its `alpha.tsx` entry point (`createFrontendPlugin`,
`createFrontendModule`); the host enables it through `app.extensions`; the
dynamic feature loader adds dynamic plugins to the same extension tree at
runtime. The constructs are `A`'s and the delivery is this section's. Legacy
mount-point configuration is transitional: still loaded, not extended.

**Legacy mount-point configuration** — the retiring YAML model.

- `Code:` `dynamicPlugins.frontend` with `mountPoints`, `dynamicRoutes`,
  `menuItems`, `routeBindings`.
- `In RHDH:` the way customers used to say "put this card on the entity overview
  page"; the model the 2.1 migration retires.
- `Store:` the old shelving plan, still up in a few aisles.

**Scalprum** — the old runtime loader behind that YAML.

- `Code:` the legacy dynamic-plugin loader.
- `In RHDH:` invisible, but it is why older customisations cannot be reordered
  the way modules can.
- `Store:` the old forklift; it still moves a few pallets.

**Stock RHDH plugin** — something Red Hat already ships.

- `Code:` `@red-hat-developer-hub/backstage-plugin-global-header`,
  `@red-hat-developer-hub/backstage-plugin-dynamic-home-page`.
- `In RHDH:` the global header with search and the user menu; the customisable
  Home page; the quickstart checklist.
- `Store:` an item the store stocks itself, under its own brand.

**Theme module** — the app-wide look, always on.

- `Code:` `rhdhThemeModule` from
  `@red-hat-developer-hub/backstage-plugin-theme`.
- `In RHDH:` light and dark themes and brand colours applied across every page
  at once.
- `Store:` the paint and lighting applied to the whole store at once.

### C. Surfaces — what a person sees

This is the layer the decision tree operates on. A page is not a component, and
a card is not a page. **Upstream**, though the words are ours, except where a
term is marked otherwise.

**Surface** _(program)_ — anywhere a person looks, at any size: shell, page,
sub-page, section or card. Used when the size does not matter yet.

- `Code:` no single construct; the decision tree always resolves a surface to
  one of the entries below.
- `In RHDH:` "the Software Templates page" and "the card on the Overview tab"
  are both surfaces.
- `Store:` somewhere in the store you look at, of any size, no size implied.

**App shell / chrome** — header, sidebar, sign-in screen.

- `Code:` app root wrapper, `NavContentBlueprint`, `SignInPageBlueprint`.
- `In RHDH:` the top bar and left sidebar that stay put as you move between
  pages.
- `Store:` the front door, the aisle signs and the counter.

**Page** — a full screen with its own address; the only kind that gets a sidebar
entry.

- `Code:` `PageBlueprint`, producing `page:scaffolder`.
- `In RHDH:` "Software Templates", "Catalog", "Search", "Settings" in the
  sidebar.
- `Store:` a whole room, with its own number on the door.

**Sub-page** — a screen nested inside a page.

- `Code:` `SubPageBlueprint`, producing `sub-page:scaffolder/templates`.
- `In RHDH:` the Templates / Tasks / Actions tabs under Software Templates; the
  General tab in Settings.
- `Store:` an alcove inside a room.

**Entity page** — the page that shows one catalog entity. Its tabs come from
plugins rather than from the page itself.

- `Code:` the `entity-page` extension; tabs arrive through its contents input,
  and in the Portal through the shared contributions attachment.
- `In RHDH:` what you get after clicking a component in Catalog — Overview, and
  whatever tabs other plugins have added.
- `Store:` a room several sellers stock; each one adds their own alcove.

**Entity tab** — a region of an entity page with its own address under that
entity. Contributed, not owned.

- `Code:` `EntityDetailTabBlueprint` in the Portal, `EntityContentBlueprint`
  upstream. The host supplies the navigation; a contribution never supplies a
  route.
- `In RHDH:` the Quality tab APME adds to a component's page.
- `Store:` an alcove in someone else's room — you can label it and link to it,
  but the room is not yours.

**Route** — the address a surface answers to.

- `Code:` the `path` on a `PageBlueprint` or `SubPageBlueprint`; code refers to
  it through a `Route ref` rather than by string.
- `In RHDH:` what appears after the host name, and what people bookmark.
- `Store:` the room number.

**Section / panel** — a region inside a page with no address of its own.

- `Code:` a component rendered by a page, for example `CustomCatalogFilters`.
- `In RHDH:` the filter column down the left of the catalog list.
- `Store:` a display table inside a room.

**Card / widget** — a self-contained block.

- `Code:` `HomePageWidgetBlueprint`, `EntityCardBlueprint`.
- `In RHDH:` the drag-and-drop cards on Home; the cards on a component's
  Overview tab.
- `Store:` a boxed display you can pick up and set down elsewhere.

**Action / header action** — a button-level contribution.

- `Code:` `PluginHeaderActionBlueprint`, `EntityContextMenuItemBlueprint`.
- `In RHDH:` the create button in the header, or "Add repository" on a plugin's
  page.
- `Store:` a labelled button on the wall.

**Nav item** — a sidebar entry.

- `Code:` derived from the page's `title` and `icon`; or `NavContentBlueprint`.
- `In RHDH:` hiding "Import Git" works by blanking the page's title and icon —
  there is no separate menu configuration any more.
- `Store:` the sign over the door.

**Form field / decorator** — an input inside someone else's form.

- `Code:` `FormFieldBlueprint`.
- `In RHDH:` the repository picker and owner picker inside a template form.
- `Store:` a blank on the form you fill in at the counter.

**Dialog** — a modal, owned by a component rather than by a construct.

- `Code:` rendered by whatever component opens it.
- `In RHDH:` the template editor, or the confirmation that appears over the page
  when you start a template.
- `Store:` a small window that opens over the counter and then closes.

**Toast / transient notification** — a short, self-dismissing message that
confirms or rejects an action. It is raised by whatever surface triggered it,
has no route, and is owned by no extension of its own. It is not the
Notifications page, which is a persistent inbox with a route.

- `Code:` a component rendered by the code that triggered it. `@backstage/ui`
  0.17.1 ships none; the nearest stock piece is `Alert`.
- `In RHDH:` the confirmation after a scaffolder run, gone a few seconds later —
  versus the bell icon that keeps a history.
- `Store:` the bell at the counter: one moment, then nothing.

### D. Rendering — what becomes pixels

Below the loader, none of the composition constructs apply. **Upstream**, plus
**RHDH** for the theme, plus one _program_ note on PatternFly.

**Loader** — the lazy handoff between "the extension exists" and "this is what
it looks like."

- `Code:` `loader: () => import('./X').then(m => <m.X />)`.
- `In RHDH:` pages appear quickly because their code is fetched only when
  opened.
- `Store:` the clerk fetching the item from the back only when you ask.

**Component** — the actual drawing.

- `Code:` `GeneralPage` in
  `packages/app/src/modules/user-settings/GeneralPage.tsx`.
- `In RHDH:` the Settings → General screen you look at.
- `Store:` the item as actually built, in your hands.

**Primitive / kit** — the packaged visual vocabulary.

- `Code:` `@backstage/ui` (BUI), `@backstage/core-components`, `@mui/material`,
  PatternFly.
- `In RHDH:` why two pages can look subtly different; this is the layer that BUI
  adoption actually changes.
- `Store:` the raw stock and standard fittings everything else is made from.

**Stock primitive** — an approved drawing unit for the release pin: a component
from `@backstage/ui` on RHDH 2.1 and later, or one from a package named in
Appendix C. A React component from anywhere else is not a stock primitive,
however ordinary it looks.

- `Code:` an import from `@backstage/ui`, or from a package named in C.1.
- `In RHDH:` `Card`, `Table` and `Button` from `@backstage/ui`; a stock page's
  own components, named in C.2 by the surface they belong to.
- `Store:` a part the store stocks, as against one you machined yourself.

**PatternFly** _(program)_ — not part of the RHDH visual language, and not a
supported choice for new Automation Portal UI. New work uses the new frontend
system, `@backstage/ui` and the RHDH theme. PatternFly survives only where
Appendix B records an exception, and what remains is custom surface that we
carry: flagged in review, narrowed over time, never a default path.

- `Code:` `@patternfly/react-core` in a `@ansible/*` package.
- `In RHDH:` a page whose controls do not follow the host theme, because its
  components are built to a different design system.
- `Store:` stock ordered from a different supplier.

**Swappable component** — a named rendering decision someone else can replace.

- `Code:` `TemplateCardComponent`, `SwappableComponentBlueprint`.
- `In RHDH:` RHDH's template card can differ from upstream Backstage's without
  forking the page.
- `Store:` a part with a standard fitting, so another make also fits.

**Theme, icons, translations** _(upstream / RHDH)_ — the shared visual and
language assets.

- `Code:` `ThemeBlueprint`, `IconBundleBlueprint`, `TranslationBlueprint`;
  `rhdhTranslationsModule`.
- `In RHDH:` dark mode, and the UI rendered in German, Spanish, French, Italian
  or Japanese.
- `Store:` paint, signage symbols, and the languages the labels print in.

### E. Our program words

These have no construct behind them. They are how we make and record decisions,
and they must not be used as if they were implementation terms. **Program**.

Terms here are ours, so their example bullet reads `In the automation portal:`.
Where a stock RHDH counterpart exists it is given as `In RHDH (stock):`; where
none exists, the bullet is omitted rather than filled with an invented one.

**Journey** — the user's task end to end.

- `Code:` not a construct; measured across pages.
- `In RHDH (stock):` "create something from a template", from the Create page to
  the finished task.
- `In the automation portal:` "create an execution environment", from the Create
  button on the execution environments page to the finished job.

**Page archetype** — the agreed layout pattern for a page type (collection,
detail, wizard, dashboard).

- `Code:` not a construct; a design decision recorded before engineering.
- `In RHDH (stock):` the "filters on the left, results on the right" collection
  layout used by Catalog.
- `In the automation portal:` the execution environments list, which is a
  collection page (Appendix A).

**Level of reuse (L0–L6)** — how much existing product a change reuses, from
configuration only up to a new plugin. Defined in section 2.2, which is the only
place the order is stated.

- `Code:` not a construct; the gate this document adds.
- `In RHDH (stock):` RHDH renames and re-declares stock pages —
  `page:scaffolder` becomes "Self-service" — without forking them.
- `In the automation portal:` renaming a page, re-declaring a page, and
  downloading a new plugin are all everyday visible things; they just cost very
  different amounts.

**Carrying cost** — the recurring cost of owning a surface: revalidating it
against each release, triaging breakage, maintaining its tests, and supporting
its users. _program_

- `Code:` no construct; it is revalidation work repeated over time.
- `In the automation portal:` the custom cards that must be retested on every
  upgrade, while the stock Catalog page does not.

**Reversal cost** — the one-time cost of removing a surface after it ships:
routes, nav items, user habits, and any code that links to it. _program_

- `Code:` no construct; it is a retirement estimate.
- `In the automation portal:` telling users that a page they bookmarked is going
  away.

**Disposition** — the decision about one piece of existing UI: Replace, Wrap,
Keep, or Contribute upstream.

- `Code:` a registry field.
- `In the automation portal:` replacing a hand-built table with the stock
  catalog table is Replace; keeping a bespoke dialog is Keep, justified.

**Custom component** _(program + scan)_ — one component whose rendering we own:
hand-written visual React, a stock component under non-trivial CSS, or one from
a second design system. It is the unit the scan counts and the unit a review
flags. It is not the unit the decision is made in.

- `Code:` an import of `@material-ui/*` or `@patternfly/*` in a `@ansible/*`
  file, or a `makeStyles` or `styled` block that goes beyond the theme's values.
- `In the automation portal:` the flagged components inside a page that
  otherwise uses stock cards.

**Custom surface** — a surface we own and must maintain across upgrades: its
route and nav item if it has them, its tests, and its look where we wrote it. It
is the unit of carrying cost, and the record sets it, not the scan.

- **Not a custom surface:** blueprints and stock primitives, theme values only,
  no CSS we own, and no route or loader tree of our own. That is an `L3`
  contribution into someone else's surface.
- **A custom surface:** CSS we own, a loader tree that is not stock, meaning a
  page or sub-page of our own, a component from a second kit, or domain chrome
  we cannot revalidate upstream.
- `Code:` not a construct; measured by ownership, not by who wrote the code.
- `In the automation portal:` a page of ours built from stock cards is a custom
  surface, because we own the route; a stock card buried under heavy CSS is a
  custom component, which makes the surface custom only if we own the page it
  sits in.

**Registry entry / tier** — the written record and the measurement bucket.

- `Code:` audit record fields.
- `In the automation portal:` the answer to "how much of our UI is bespoke, and
  is it going down?"

**Compass** _(program)_ — the UX-owned workflow for auditing the Automation
Portal's UI from its legacy journeys and planning the new frontend system and
BUI targets: a journey inventory and page archetypes. It is a tool, not a
construct, and it has no runtime presence.

| Compass is                                | Compass is not                                        |
| ----------------------------------------- | ----------------------------------------------------- |
| UX-owned audit and migration planning     | an engineering deliverable or a runtime artifact      |
| input to disposition and journey sign-off | a feature mockup or an implementation source of truth |
| may reference prototypes under UX control | a shipped product route until separately productized  |

- `Code:` none; no package, no export.
- `In the automation portal:` Compass says what to migrate and when a journey is
  signed off. It does not define production UI without that sign-off.

**Seam** _(program)_ — the point where one surface hands a task to another:
the Create action on a list of execution environments is a seam between browsing
them and creating one. A journey can be right on both sides of a seam and still
feel wrong, which is why gate 0 records where the person enters.

- `Code:` no construct; it is a boundary between two surfaces.
- `In the automation portal:` pressing Create on the execution environments page
  and landing on a page that lists every template in the product.

**Drift check** _(program + scan)_ — the advisory drift check proposed in
`#1040`: `scripts/check-bui-drift.mjs` against `bui-baseline.yaml`. It is not in
CI yet (`4.3`), and neither file is in this repository. When it runs it fails on
a new non-BUI import, or on the baseline growing. It counts components, not
surfaces (`D.3`).

- `Code:` an import of `@material-ui/*`, `@patternfly/*` or `@mui/*` in a
  workspace file, counted per file against a frozen baseline.
- `In the automation portal:` a pull request that adds a Material UI `Card` and
  trips the advisory job, while a bespoke page built only from `@backstage/ui`
  passes it.

**Plugin Factory intake** — the program's route for decisions this document does
not make: whether a journey should exist at all (gate 0), and a net-new plugin
(`L6`). It is product intake, not a UI construct.

- `Code:` none; no package, no export.
- `In the automation portal:` the review that decides whether converting a
  repository from another tool is something the portal should do, before any
  surface is chosen for it.

### F. Sounds like UI, isn't

**Software template** — the catalog entity the page lists.

- `Code:` kind `Template`, `v1beta3`.
- `In RHDH (stock):` each card you click on the Software Templates page is a
  template; the page itself is not one.

**Scaffolder action / task** — a step in a template, and a run of one.

- `Code:` a backend action; a task record.
- `In RHDH (stock):` the "Tasks" tab showing the runs you started, which is a
  different tab from Templates.

### G. Terms awaiting definition

Words that appear in program discussion without an agreed meaning are recorded
here, so that nobody invents a definition for them mid-argument. None may be
used in a decision in this document until it is defined and moved into sections
A to F.

None at present.

## 2. Framing

### 2.1 The three axes

Every UI change has three independent properties. Most arguments in this area
are two people answering different ones, each correctly.

**Architecture** — how it attaches to the host. On RHDH 2.1 and later that means
the new frontend system plus blueprint registration; the alternative is legacy
mount-point configuration, which is retiring. Nobody chooses this: it is a host
requirement set by the release we ship on. The consequence: "it's just a
blueprint" answers this axis and no other, so it can be true while the change is
entirely custom in appearance.

**Surface** — what it looks and feels like, and how it is built. This axis is
asked twice, usually by different people. _Experience_ — visual and interaction
intent, and whether it is good enough for the customer — is UX's judgment, made
at a reuse level. _Implementation_ — loader, blueprint, stock components, tests
and the carrying cost that follows — is engineering's. From stock to bespoke the
same options apply: a stock primitive, a composition of stock primitives, a
stock primitive with CSS overrides, then a bespoke component. A stock primitive
with non-trivial CSS is a custom component; a surface is custom when we own it,
whether or not its parts are stock. The drift check measures only the
implementation part.

A UX objection can send a decision back to a lower reuse level. An engineering
objection rejects the build, not the journey.

**Journey** — steps, entry and navigation: how a person gets there. From
embedded to a new page: a contribution inside an existing surface with no
`Route` of its own, then a stock page with a stock `Nav item`, then a stock page
with a custom `Nav item` or `Action`, then a new page with a new `Nav item`.
This is the axis UX owns, and the most expensive one to reverse, because people
bookmark routes and learn nav items.

| Axis         | Question                                          | Decided by                                        | Carrying cost | Measured by                         |
| ------------ | ------------------------------------------------- | ------------------------------------------------- | ------------- | ----------------------------------- |
| Architecture | how does it attach                                | the host; not negotiable                          | none          | not measured                        |
| Surface      | what it looks and feels like, and how it is built | UX for experience; engineering for implementation | low to high   | the drift check, for implementation |
| Journey      | steps, entry and navigation                       | UX                                                | highest       | registry level                      |

**Scope is not an axis.** Product and the business unit own the objective, the
scope, and whether the work is taken on at all; a product manager can veto or
defer intake to Plugin Factory. That is a layer above the three axes, not a
fourth one: it decides whether a decision gets made, not how.

**Every decision states a position on all three axes.** A complete position has
no adjectives in it, for example: stock page, stock components, stock nav item,
one configuration predicate. Anything shorter is answering one axis and leaving
the others to be inferred, which is how the same proposal can sound cheap to one
person and expensive to another.

Three common partial statements:

- "It's just a blueprint" — architecture only.
- "It's just a filter" — architecture and surface, silent on journey.
- RHDH renaming "Create" to "Self-service" — architecture unchanged, surface
  unchanged, same route and same nav item. A change a user can see that moves
  nothing on any axis, which is exactly why it was cheap.

### 2.2 Ordering by carrying cost

**Reuse levels (L0–L6)** are a fixed order, cheapest first: how much UI we own
and retest on every RHDH release, from configuration only at L0 to a new plugin
at L6. The order is carrying cost, and later sections say _level_ and mean this
list.

| Reuse level | Create execution environment                                                      |
| ----------- | --------------------------------------------------------------------------------- |
| L0–L1       | the stock templates page and its nav item, unchanged                              |
| L0 (target) | `templateFilter` config on the stock templates sub-page, no second list           |
| L3          | a filter through the sub-page's `templateFilter` input, if config cannot state it |
| L5 (today)  | the Create tab's own template list, which we carry                                |

A page can pass the import scan and still stop at L4 or L5, because we own its
route and shell. The record's `level` and `alternatives` are authoritative over
the scan (`4.3`), and Appendix A is the full case.

A stock surface is maintained and tested upstream. A surface we build is
maintained and tested by us, on every RHDH release, with whatever staff we have
at that time. That difference, repeated across a release cadence, is the
dominant cost of custom UI — larger than the effort to build it and larger than
the effort to remove it.

**Reversal cost sets the tiebreaker, not the order.** Removing something after
it ships is a real cost: routes get bookmarked, nav items get learned, other
code links in. But it is paid once, by whoever refactors later. Carrying cost is
paid every release, by whoever is on staff then. The two can also point opposite
ways: adopting a stock page that upstream later deprecates carries nothing while
it lasts, yet is expensive to reverse once users depend on it. That case is why
both costs are recorded rather than collapsed into one number.

The levels, expressed as carrying cost:

- **L0** — an existing extension, unchanged in behaviour and ownership: only its
  declared metadata or configuration changes — title, icon, order, filter
  predicates. Nothing of ours renders, and the surface is not ours. Appendix E
  is a shipped example.
- **L1** — reuse a whole stock page with its stock nav item. Nothing to carry
  but the configuration that enables it.
- **L2** — reuse a stock sub-page, or swap one nested component. Carry the
  swapped component only.
- **L3** — contribute into a surface someone else owns: entity tab, card, home
  widget, nav item, action. Carry our contribution, revalidated against the
  host's releases.
- **L4** — compose a new page or sub-page from stock primitives. Carry the page,
  its route, its nav item, and its test coverage; the components stay
  upstream's.
- **L5** — a new page with bespoke components. Carry L4 plus the look, the
  interactions, and their tests.
- **L6** — a new plugin. Carry L5 plus packaging, delivery and upgrade
  coordination.

**"Largest surface first" is only a proxy.** The largest applicable surface
usually contains most of what the journey needs, so exhausting it is the fastest
route to the cheapest answer. But size is not the rule, and the largest surface
is the wrong starting point when it does not own the shape of the journey
(section 2.4). "Applicable" means that it does.

**Stock is not free either.** A stock surface that forces a bad workflow carries
its own recurring cost: support load, workarounds, and users going around the
product. The comparison is always between two carrying costs, never between
"some custom UI" and "no custom UI".

**Not all custom carries the same way.** A custom component is one of two kinds,
and the kind decides whether it belongs in a budget or in a queue.

- **Domain custom** — the component exists because of what the product does: a
  dialog that pushes an image to Controller, a renderer for a Builder definition
  file, a signing verdict. No platform will ever ship these, and no amount of
  upstream work retires them. Budget them, and judge them on quality rather than
  on count.
- **Platform-gap custom** — the component exists because the surface we need
  cannot be expressed yet: a page header, a column set, a status tone, an empty
  state. It would be equally custom for a Kubernetes catalogue. It is a
  temporary cost, and its measure is not lines but the issue that removes it.

**The substitution test decides which.** Swap the domain: if the component would
still exist, unchanged, on a different domain's page, it is a platform gap. If
it would become meaningless, it is domain custom. The test is cheap, needs no
tooling, and separates two things a line count reports identically.

The split changes what a record asks for. Platform-gap custom needs a recorded
deletion trigger — the `upstream_issue` that makes the code removable (`4.1`) —
and its carrying cost should fall over time. Domain custom needs only a
`justification`, and its carrying cost should stay. Without the split, both read
as "custom", a large diff looks uniformly expensive, and the conclusion is that
the platform cannot serve the domain — which is the opposite of what a gap
means.

**A gap is evidence about the host, not about the domain.** Every platform-gap
component says the host cannot yet be composed into a different product. That is
worth filing as such, with the consumer named. A host that expects to be branded
by other products needs page-level seams, not only primitives, and this list is
the measurement of which seams are missing. One issue per gap, naming every
consumer that hit it, is a stronger argument than the same request filed
piecemeal by each team.

**Browsing starts you low.** The Backstage UI storybook is the only rendered
catalogue upstream publishes, and it is a catalogue of parts: components, layout
primitives, home-page widgets, search parts, and three stories under `Recipes/`
and `Guidelines/`. A story renders one thing in isolation. It carries no route
and no nav item, so it cannot show an assembled surface, and L1 and L2 — reuse a
whole page, reuse a sub-page — have nowhere to appear in it at all. Widgets and
components are what L3 contributions and L4 compositions are _made of_, which is
why a gallery makes those levels easy to imagine and makes every journey look
like something to compose. `C.4` and `C.5` are the other half of the inventory; read
them before the gallery, not after.

**Both directions are drift.** There are two ways to avoid a cheap answer:
customise the stock surface until it is bespoke, or leave the stock surface
alone and build a new one. The first adds custom components without adding a
route; the second adds a route, and with it a surface we own. A registry that
measures only one of them rewards the other, which is why an entry records
`level`, every surface we now own, and what must be revalidated, while the scan
covers the components inside them (section 4).

**The order is walked, not negotiated.** A decision that skips a level states,
in one sentence, why the skipped level is not good enough, and brings the
evidence that sentence rests on. Both go in the record. Without them, "we
considered it" and "we did not think of it" are indistinguishable, which is the
state the execution-environment discussion started in.

**Exit criteria.** Each level has an artifact that has to exist before the next
one is a legitimate answer. These are not permissions — each level is priced, not
prohibited (`0`) — they are the price of the skip: a level may be left, but the
receipt comes with it, and the receipt lands in `alternatives` (`4.2`).

| Level | Before leaving it                                                                | Artifact                              | Owner                                   |
| ----- | -------------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------- |
| L0    | every config key read, alpha schema included, and the predicates tried           | the keys, in one line                 | engineering                             |
| L1    | the page walked in a running host, not the storybook (`C.5`)                     | one sentence on the journey gap       | UX                                      |
| L2    | the swap prop or input named, its absence shown in the page's source             | the prop and the line it is hardcoded | engineering                             |
| L3    | the page's `inputs` read, the missing one filed or already an issue              | `upstream_issue`, `filing_stream`     | engineering, product for the stream     |
| L4    | a stakeholder saw it in a running build, not a mock, with the receipts           | the review and its date               | UX and the product owner                |
| L5    | each bespoke component names the primitive it needed; upstream filed or declined | `custom_surfaces`, a reason each      | engineering lead, product for a decline |
| L6    | intake accepted the plugin: owner, name, lifecycle, delivery stream              | the intake decision                   | intake                                  |

Three properties make the criteria work rather than become a ritual. **They are
dated, not permanent:** when the blocker clears — the input lands, the issue is
fixed — the criterion is met after the fact, and the decision goes back down the
ladder. Appendix F's exit section is that rule applied. **They name a person, not
a committee,** because a receipt nobody owns is a sentence nobody checked.
**They are cheap at the bottom and expensive at the top,** which is the point:
L0 costs a reading, L5 costs a pull request. The levels are priced; the criteria
are what the price buys.

### 2.3 Gap classification

This section applies only once a surface already hosts the journey, meaning
section 2.4 has found a native surface that performs the shape of the step. When
that surface does not do what the goal needs, the gap is one of four kinds. The
kind is not cosmetic. It determines who fixes it, how long that takes, whether a
local workaround is affordable, and which repository an upstream issue belongs
in. None of the four labels is a construct: they never appear in code, and they
are not vocabulary from section 1.

The four labels map onto terms defined in section 1:

| Gap label         | Term that defines it               | Section | Classified at | Recorded as      |
| ----------------- | ---------------------------------- | ------- | ------------- | ---------------- |
| missing wiring    | Wiring; Installed vs registered    | A       | gate 2        | `gap: wiring`    |
| version lag       | Stream (the release the host pins) | B       | gate 2        | `gap: version`   |
| missing slot      | Extension input / extension point  | A       | gate 2        | `gap: slot`      |
| missing primitive | Primitive / kit                    | D       | gate 2        | `gap: primitive` |

**Missing wiring** — the extension exists in the installed package, but the app
has not registered or enabled it.

- `Code:` the export exists, but there is no matching entry in `features: []`,
  `app.packages`, or `app.extensions`.
- `In RHDH:` a plugin is present in the image and still absent from the sidebar
  until an administrator enables it in configuration.

**Version lag** — the capability exists in a Backstage release newer than the
one the host pins, so it is absent from everything we run.

- `Code:` the key or input is in upstream's `extensions.tsx` at a tag the host
  has not consumed, and not in the tag it has. `templateFilter` on
  `sub-page:scaffolder/templates` is the case: absent in 1.54.9, a config key
  from 1.55.0, and an input after that.
- `In RHDH:` the product behaves as though the feature does not exist, and no
  configuration enables it, because it is not in the code that shipped.
- `Fix lives in:` the host — an RHDH release that consumes the newer Backstage.
  No upstream issue is needed, because the code is already written.

**Missing slot** — the surface is the right place for the content, but the
plugin that owns it declares no extension point for content of that kind.

- `Code:` the owning extension has no `createExtensionInput(...)` accepting the
  extension data ref you need to supply.
- `In RHDH:` the templates sub-page accepts `formFields` and a template filter,
  but has no input for a banner or a toast (`1.C`).
- `Fix lives in:` the repository that authors the plugin declaring that surface
  — `backstage/backstage`, `redhat-developer/rhdh-plugins`, or this repository.

**Missing primitive** — `@backstage/ui` has no component that does this, and no
arrangement of existing components reproduces it.

- `Code:` no `@backstage/ui` export matches the need, and no composition of
  existing components plus the theme's values (colour, spacing, type) reproduces
  the behaviour.
- `In RHDH:` there is no toast component to compose from at all (`1.C`);
  `@backstage/ui` 0.17.1 ships none.
- `Fix lives in:` `backstage/backstage` for `@backstage/ui`, or
  `redhat-developer/rhdh-plugins` for the theme.

**Check order: wiring, then version lag, then slot, then primitive.** The
cheapest explanation is the most common one. "The header cannot show our button" is usually an
unregistered module, occasionally a missing input, and rarely a missing
component.

| Gap         | Who fixes it                      | Lead time         | Local workaround                  | Workaround cost            |
| ----------- | --------------------------------- | ----------------- | --------------------------------- | -------------------------- |
| Wiring      | us, or the customer administrator | days              | none needed                       | none — it is configuration |
| Version lag | the host, by advancing Backstage  | one host release  | build it, then delete on upgrade  | custom surface             |
| Slot        | maintainers of the owning plugin  | weeks to quarters | a feature override of the surface | custom surface             |
| Primitive   | upstream Backstage or RHDH design | quarters          | write a component                 | custom surface             |

Three misclassifications cause most of the damage:

- **Wiring treated as a primitive.** A component is written for something the
  product already ships, and is then maintained forever — a page header rebuilt
  when the app simply had not registered the module that supplies one.
- **Version lag treated as a missing slot.** An upstream issue is filed for
  something that already exists in a newer Backstage, and closed as
  already-implemented. Nothing is missing; the host is behind. Appendix A is
  this case: `config.templateFilter` arrived in 1.55.0 and the host pins 1.54.9.
- **Slot treated as a primitive.** A whole page is forked to add something the
  owning surface could accept, when the honest request was one extension input
  upstream. Appendix B is this case: the panel is forked because the owning
  surface has no `hostShipActions` input, and the fork buys a permanent copy.

The classification also answers the question the tree asks at this point. It is
not "should we open a BUI pull request" but "which of the four is absent, and
therefore which repository owns the fix": `backstage/backstage` for a primitive
in `@backstage/ui`, the repository that authors the plugin for a slot, and the
host configuration for wiring.

Every registry entry records `gap` alongside `level`, so a run of slot gaps
across several journeys surfaces as one upstream ask instead of N local
workarounds.

### 2.4 Journey decomposition

Section 2.3 assumes something already hosts the journey. Ansible-domain journeys
rarely have an upstream owner: converting another tool's repository into Ansible
content is X2Ansible, and assessing the quality of Ansible content across a
fleet is APME. Both exist as surfaces we built — one as a page in
`rhdh-plugins`, one as entity tabs in this repository — which is what makes them
the interesting case. They are new to the product and not new in shape, and the
work is to see which of their parts are new content and which are new shape.

No journey is new in shape; it is new in content. Decompose the journey into
steps, then ask for each step whether a native surface already performs that
kind of step.

| Journey shape                  | Job to be done                                      | Native surface                  | Portal example                  | Stock sufficient?                                | Blueprint today?                                |
| ------------------------------ | --------------------------------------------------- | ------------------------------- | ------------------------------- | ------------------------------------------------ | ----------------------------------------------- |
| Find or pick something you own | find the thing I can act on                         | Catalog                         | the execution environments list | partial: a collection page, not a list of EEs    | `PageBlueprint` over stock components           |
| Run a job from a repository    | get this repository converted, and know it finished | Software Templates              | X2Ansible                       | yes: the stock page and task sub-page            | stock page and sub-pages                        |
| See the status of one thing    | know whether one item is healthy                    | entity page tab or card         | the APME quality tab            | yes: one tab and one card                        | `EntityContentBlueprint`, `EntityCardBlueprint` |
| Compare many things            | see which items need attention                      | Catalog-like collection page    | the APME findings list          | partial: Catalog is a catalog, not a status view | `PageBlueprint` over stock components           |
| Fleet health                   | know the health of everything at once               | none: no stock dashboard shape  | the APME fleet view             | no                                               | partial: custom region (Appendix B)             |
| Review proposed changes        | approve or reject each proposed change              | none: no stock review workbench | the APME workflow               | no                                               | partial: custom region (Appendix B)             |
| Change account or org settings | change my own settings                              | Settings                        | not used yet                    | yes                                              | stock sub-page                                  |
| Guided multi-step input        | supply the inputs a job needs                       | scaffold template form          | the EE create form              | yes                                              | `FormFieldBlueprint`                            |

**A Catalog page is a catalog, not a status dashboard.** Mapping a fleet-health
view onto `L1` rests on the stock page being the right journey for the job, and
that needs a record like any other claim (`4.1`). `Stock sufficient?` says
`partial` where the stock shape covers the content but not the job.

Compass is the UX audit that produces this inventory (`1.E`). It informs what to
migrate; it does not define production UI without a per-journey sign-off.

**Continuous and discrete jobs.** A job someone moves through in one sitting is
continuous: prefer one stock surface with a filter or configuration over a
second list or tab, and make the extra surface justify itself. A job someone
does at different times is discrete: separate surfaces are fine, and the mapping
above is the test. Either way the seam is recorded at gate 0, because that is
where the person enters. A discrete job still pays at the seam: a second list on
the far side of a button is a context switch even when the two jobs are
separate.

**Converting a repository from another tool.** X2Ansible is this journey, built
as a page we own. Read that page against the decomposition rather than treating
it as a precedent: the steps are choose a repository, run a conversion, follow
progress, review the result. Choosing and running are Catalog and Software
Templates; progress is the stock task sub-page; the result is a card or a
section on that task page. The novelty is a scaffolder action and a template
entity, which are backend code and data rather than surface. The failure mode is
building a dedicated converter page when the product already has a job runner.

**Assessing content quality.** "Status of one thing" is the entity page: a tab
and a card. "Compare many things" is a collection page. That is the shape the
APME contribution already uses.

**Novelty in the domain does not imply novelty in the surface.** New domain
content attaches to existing surface shapes. Only a genuinely new shape, such as
a canvas editor or a side-by-side diff workbench, justifies a new surface, and
even then it composes from existing primitives.

**Exit.** If no native surface performs the shape of any step, the work is a new
product decision rather than a UI decision. It goes to Plugin Factory intake and
this tree stops. New user journeys are out of scope for this program.

## 3. The decision tree

Four gates, walked in order, stopping at the first good-enough answer. A person
walks the tree; its output is one paragraph that a reviewer can check against
the vocabulary in section 1. No gate is skipped, and no gate revisits what an
earlier one settled.

"Good enough" means one thing throughout: the person reaches the goal without
visiting a surface that exists only to hand them to another one, and without a
surface of ours being created unless gate 3 has justified it. Moving between
surfaces we already own is normal — Appendix A does exactly that — and what the
tree forbids is inventing a doorway. Experience quality inside the journey —
context, flow, completion — is UX's call. Whether the chosen reuse level is
built correctly — NFS, blueprint registration, stock components, tests — is
engineering's (section 2.1).

The tree is per change, not per programme. One journey routinely produces
several records, and the execution-environment work is three templates, one
predicate and one action, not one decision.

### 3.1 Gate 0 — which surface owns the journey?

Decompose the journey into steps, then look up each step's shape in the section
2.4 table. A step with a shape has an owner; this gate only asks whether every
step has one.

- **Every step has a shape.** Go to gate 1, starting from the surface that owns
  the step the journey is named after.
- **Some steps have a shape and some do not.** The shaped steps proceed at gate
  1. The unshaped one is either a genuinely new shape, which is the exception in
     section 2.4 and the subject of gate 3, or a product decision that goes to
     Plugin Factory intake. Appendix B is this case: the review workbench has no
     owner, and every step around it does.
- **No step has a shape.** Nothing to configure, reuse or extend. This is a
  product decision rather than a UI decision: it goes to Plugin Factory intake
  and the tree stops here.
- **The step is not a surface at all.** A scaffolder action, a backend plugin, a
  catalog processor, a permission. Section 1.F exists to catch this: it is built
  as backend code and data, and the UI question becomes how to show its result,
  which returns to the first case.

**Recorded:** the job to be done in one sentence, whether it is continuous or
discrete, the surface that owns each step, and where the person enters the
journey. The entry point is part of the decision, because it is often another
journey's surface reached by an action. When it is, the seam between the two
journeys is the thing to look at in review (Appendix A).

### 3.2 Gate 1 — what is the lowest level that is good enough?

Gate 1 runs twice. The same four rows, asked by different people: once for
experience, once for reuse. Neither pass substitutes for the other.

**(A) Experience pass — UX, with product for business fit.** What is the job to
be done, does the workflow stay continuous, how often does the person switch
context, and does the outcome match what the customer asked for? When the job is
continuous, one stock surface plus configuration beats a second list or nav item
(`2.4`).

**(B) Reuse pass — engineering.** Walk L0 to L3 on the owning surface, in
carrying-cost order (`2.2`). The extension must be declared through a blueprint,
and its loader must draw on approved stock (`1.D`); a legacy mount point or a
default legacy MUI tree is not an option. L4 and above are absent from this
table on purpose: they are priced in `2.2` and entered only through gate 3.

| Level | What you try                                                                                           | Good enough when                                                       |
| ----- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| L0    | configuration: title, icon, order, filter predicates                                                   | the surface already does it, with different settings                   |
| L1    | the whole stock page, with its stock nav item                                                          | the stock page is the right page for the journey                       |
| L2    | a stock sub-page, or one swapped nested component                                                      | one part of the page needs replacing, not the page                     |
| L3    | a contribution into someone else's surface: entity tab, card, widget, nav item, action, catalog column | the goal is one block of content or one action inside an existing page |

Walk the rows in order and stop at the first row that passes both passes. A
change that stops at L0 or L1 adds no surface of ours and carries only
configuration. Anything that stops at L3 carries one contribution, revalidated
against the host's releases.

**If the experience fails, reuse does not rescue it.** A surface that is cheap
to reuse and wrong for the journey is still wrong. Record the UX inadequacy
against the lower levels in `alternatives`, so a cheaper option is rejected for
a stated reason rather than left out: Appendix A does exactly this, `L3` with
`templateFilter` against `L5` with the Create tab.

**When the surface is not good enough, do not jump to a new surface.** Go to
gate 2 and name what is missing. "Ship with the gap" is a legitimate outcome
here and is recorded as a decision: a stock surface that is ninety percent right
and stays maintained usually beats one that is a hundred percent right and ours.

**Wrap and extend.** If the gap is real and the journey cannot wait, the next
move is still not a new page. It is a feature override of the owning surface
plus our contribution beside it: the stock page stays, and the missing piece is
added where the page allows it. That is L3 plus an override, and it is the only
local move that keeps the stock surface's carrying cost.

**Recorded:** the level, and for every level below it, in order, one line saying
why it was not adequate plus the artifact that licensed leaving it (`2.2`, and
section 4). That list is what section 2.2 means by the
sentence a skipped level requires; a level with no named inadequacy is one
nobody considered. A more expensive level that somebody proposes later is
recorded the same way, so the proposal is answered rather than absorbed.

### 3.3 Gate 2 — what is actually missing?

Enter this gate only when both passes of gate 1 are recorded: the experience
pass and the reuse pass. Classify the gap with section 2.3 — wiring, version
lag, slot or primitive — and take the outcome that matches.

Before slot or primitive classification, rule out the two wiring cases and
version lag, because all three look like a missing capability and none is:

- **Installed but not wired.** The blueprint is registered and the loader is
  mounted nowhere: a `features` or `app.extensions` gap, fixed in configuration.
- **Still on legacy mount points.** The surface works through legacy
  configuration today and the fix is to move it to the new frontend system. That
  is a wiring or migration gap, not a missing slot.
- **Version lag.** The capability exists in a Backstage release newer than the
  one the host pins, so it is absent from everything we run. Nothing is missing
  and nothing needs filing: the code is already written upstream (`2.3`).

There are four outcomes, and each ends somewhere different.

- **Fix and continue.** A wiring gap: the extension is installed and not
  registered. Fix the configuration and return to gate 1's level. Nothing is
  carried.
- **File and wait.** A slot or primitive gap with a deadline. The repository is
  decided by the filing stream (`1.B`), not by preference, and the deadline is
  what stops the wait from becoming the plan.
- **File and work around.** The workaround needs one sentence of justification,
  and the upstream issue is filed anyway. The issue is what makes the workaround
  deletable; without it, the workaround is inherited. Appendix F is this outcome
  worked end to end: a slot on the stock catalog page, an ask upstream, and an
  exit written into the record.
- **Wait for the host, or build to delete.** A version lag: wait for the release
  that carries it, or work around it and delete the workaround on upgrade.
  Either way the record names the target host release, because a wait without a
  named release is the plan.

**Present before building.** The gap analysis and the proposed workaround go to
the UX journey owner together, as a proposal, before any code. The carrying cost
is estimated jointly: experience by UX, revalidation by engineering. Reviewing a
gap analysis is cheap; reviewing a built page is not.

**Recorded:** the gap, the filing stream, the upstream issue where one exists,
and the deadline, the target host release, or the justification.

### 3.4 Gate 3 — which primitive, if the level reaches L4?

Only a change that has already justified leaving the owning surface gets here,
and composition is the default. The questions are narrow.

- Does a `@backstage/ui` primitive already do this, alone or in combination
  (section 2.3, missing primitive)?
- Does the theme's values — colour, spacing, type — cover the difference, or is
  the difference a new visual idea?
- Is the new component doing something, or only reproducing something on the
  the product already ships under a different name?

Every custom component that survives these questions gets one sentence of
justification and a name in the registry, so that section 4 can count and
revalidate them.

**Recorded:** each custom component and its justification. Appendix B is a
change that reached this gate legitimately.

### 3.5 What the tree does not decide

- Whether the journey should exist. Gate 0 hands that to Plugin Factory intake.
- The content: which templates, which fields, which actions, which columns.
- Backend behaviour, data model and permissions.
- Naming beyond the one case the tree cares about, which is whether the change
  creates a nav item.

## 4. Recording a decision

One record per change, written when the decision is made and stored next to the
code, one file per record under `docs/ui-decisions/`. It is not a design
document; it is one screen. Section 4.4 is a filled record, and Appendix A is
the case it came from.

### 4.1 Fields

| Field                  | Holds                                                                                                        | From       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ | ---------- |
| `job_to_be_done`       | the outcome in one sentence, and the surface the person enters it from                                       | gate 0     |
| `navigation`           | labels, sidebar versus tab versus deep link; UX owns it                                                      | gate 0     |
| `workflow_continuity`  | one surface plus configuration, or a multi-hop flow; UX owns it                                              | gate 1 (A) |
| `business_fit`         | the product objective, and whether the work is in scope                                                      | gate 1 (A) |
| `experience_cost`      | the nav pattern's carry and reversal cost, estimated with UX                                                 | gate 1 (A) |
| `architecture`         | NFS, blueprint registration and a stock loader, yes or no                                                    | gate 1 (B) |
| `level`                | the level the change stops at, L0 to L6                                                                      | gate 1     |
| `alternatives`         | levels, cheapest first, each with why it was not adequate, and the artifact that licensed leaving it (`2.2`) | gates 1–3  |
| `custom_surfaces`      | every surface we now own, named                                                                              | gate 3     |
| `revalidation_surface` | what has to be retested on each RHDH release                                                                 | gate 1     |
| `reversal_cost`        | what removing it later costs: routes, nav items, links, habits                                               | gate 1     |
| `gap`                  | wiring, version lag, slot or primitive, or none                                                              | gate 2     |
| `filing_stream`        | Backstage upstream, the RHDH product stream, or the Automation portal                                        | gate 2     |
| `custom_kind`          | domain or platform gap, decided by the substitution test (`2.2`)                                             | gate 2     |
| `upstream_issue`       | the issue whose landing removes platform-gap custom; `none` for domain custom and for version lag            | gate 2     |
| `justification`        | one sentence, wherever a level was skipped or a component written                                            | gates 1–3  |

`custom_kind` is a gate-2 field although the custom it describes is built at
gate 3, because `upstream_issue` depends on it: a platform gap needs one, domain
custom and version lag do not. The substitution test is applied when the gap is
classified, which is before anyone decides what to build.

When the levels disagree — a contribution into someone else's page that carries
a bespoke region inside it — `level` records the highest level any part of the
change occupies, and `custom_surfaces` says where the bespoke part actually
sits. Appendix B.6 is that case.

### 4.2 The alternatives list

`alternatives` is the field that makes the rest reviewable. It is ordered
cheapest first, so the levels were walked rather than sampled. Every level below
the chosen level appears, because skipping one is what this document exists to
surface. Every level above it that somebody actually proposed appears too,
because "we could just build a page" is a proposal to answer rather than absorb.
Each line carries its reason and, where a level was left, the artifact `2.2`
asks for — the keys read, the page walked, the prop named, the issue filed. A
reason without an artifact reads like consideration and is usually its absence,
which is the failure mode this field exists to catch.

### 4.3 What the check can and cannot validate

The advisory drift check proposed in #1040 (`bui-baseline.yaml`,
`scripts/check-bui-drift.mjs`) reads source. It is not in CI yet; what follows
is what it will and will not prove once it lands. It covers one field only:
whether new non-BUI imports appeared, and whether the baseline grew. That is a
floor on custom components, not a count of `custom_surfaces`, because a surface
can be ours while every component in it is stock. The scan approximates the
component rule; it does not decide it.

Everything else in the table is a claim about intent, and imports cannot see it.
A bespoke page written entirely in `@backstage/ui` produces no finding, and a
stock page with one configuration predicate produces no finding either. The
record exists precisely to hold what the check cannot:

- **`level`** is a claim about reuse, not about libraries.
- **`job_to_be_done`** is a claim about a journey, which exists in no file.
- **`gap`** is a claim about what the product is missing, which is what makes an
  upstream ask possible at all.

The two measurements answer different questions and are expected to disagree. A
low flagged percentage against an `L5` record means the bespoke part is
composition rather than imports: the Create tab's template list in Appendix A is
that case. A high flagged percentage against an `L4` record means we own a route
built largely from other people's parts. In both cases the record is
authoritative, and the disagreement earns one sentence in the record.

So the two artefacts divide the work. The check enforces the ceiling on custom
components; the record explains the position on the surface, the journey and the
gap. Neither substitutes for the other, and a green check says nothing about
whether the decision was a good one.

There is a cheap enforcement left for the record itself, and it is worth doing
once there are enough records to be worth parsing: a schema check that fails
when a record omits a cheaper level than the one it chose, or when an
alternative has no reason. That catches the one failure mode a reviewer reliably
misses, which is an incomplete alternatives list.

### 4.4 A filled record

The record for Appendix A, in full:

- **Job to be done:** create an execution environment. Entered from the Create
  button on the execution environments page.
- **Workflow continuity:** two discrete jobs with one handoff. The seam is the
  Create button, and a second template list on the far side of it is the context
  switch UX rejected.
- **Navigation:** the sidebar entry stays and the Create button stays on the
  collection page. The `L3` correction removes a route rather than adding one.
- **Business fit:** in scope: an existing journey under the portal adoption.
- **Experience cost:** one press from the list to the grouped templates, and no
  new nav pattern.
- **Architecture:** stock page extensions registered through `app.extensions`,
  with no legacy mount points.
- **Level:** L5 — the Create tab renders its own template list, and section 4.1
  records the highest level any part of the change occupies. `custom_surfaces`
  says where that part sits; the page around it is L4, and the proposal is to
  come back down to L3.
- **Alternatives, cheapest first:**
  - L0 with `groups` — sections the templates, but the page still lists them
    all.
  - L0 with `templateFilter` — the answer we want, unavailable in 1.54.9 and
    present from Backstage 1.55.0. It is a configuration key, so landing it
    costs a value rather than a contribution.
  - L1 — the stock page and its stock nav item, which serves browsing the
    product rather than the person who opened a page about execution
    environments.
  - L2 — one nested component is not the unit; the Create tab is a whole
    section.
  - L3 — a filter through the sub-page's `templateFilter` input. Correct in
    kind, and unnecessary here: a `spec.type` predicate is serialisable, so
    configuration expresses it and a module would say what a value can say.
  - L4 — a page of ours built from stock parts. The page shell is at L4 already;
    the part in question, the Create tab's list, is not made of stock parts, so
    L4 does not describe it.
- **Custom surfaces:** the EE page shell and its tabs; the Create tab's template
  list.
- **Revalidated per release:** both, plus the `spec.type` predicate when
  scaffolder changes how templates are selected.
- **Gap:** version lag — `config.templateFilter` exists from Backstage 1.55.0
  and the host pins 1.54.9. Nothing is missing upstream, so a missing-slot
  record would file an issue that would close as already-implemented.
- **Filing stream:** RHDH product stream. The key is already upstream; what we
  wait on is an RHDH release that consumes 1.55.0 or later.
- **Upstream issue:** none. The remover is a version, not an issue, and that is
  what distinguishes a version lag from a missing slot.
- **Custom kind:** Platform-gap custom (the template list exists because
  `templateFilter` is missing from the stock page).
- **Reversal cost:** medium. The page has a route and a nav item, so removing it
  leaves bookmarks that 404.

The form fields the execution environment templates use are a separate record
(`A.4`). They are `FormFieldBlueprint` contributions into the stock template
form, not part of this seam.

### 4.5 The review test

A reviewer needs four answers, and the record supplies them in this order:

- What is the cheapest level this change could have stopped at, and why did it
  not?
- Which surface does this team now own that it did not own before?
- If this ships and the product moves, what does it cost to take back out?
- Who owned navigation and continuity, and is that in the record?

A record that cannot answer these is not ready to merge, and the answer is more
analysis rather than more code.

## Appendix A — Create execution environment

The case the tree was written against. Three software templates create an
execution environment, differing in what the person supplies. UX wanted one
continuous flow; engineering proposed the stock Software Templates page with a
filter. Both were describing the same answer and neither could show it, because
the argument was about a page and the decision was about a seam.

### A.1 Gate 0 — the journey, and where it starts

Decomposed: browse the execution environments you have, open Create, choose one
of three templates, fill its form, run it, watch the task.

Choose and run are Software Templates, the form is a scaffold template form, and
progress is the stock task sub-page. Every step has an owner (section 2.4), so
nothing here is a new product decision.

The entry point is the interesting part. Today it is a **tab**, not a sidebar
entry and not a header action: `portal-scaffolder` declares a page (`page:ee`,
`noHeader: true`) whose body is `EETabs`, with a Catalog tab and a Create tab,
built from `@backstage/core-components` `Header` and `HeaderTabs`.

- `Code:`
  `workspaces/content-development/plugins/portal-scaffolder/src/alpha.tsx` for
  the page; `components/ExecutionEnvironments/TabviewPage.tsx` for the tabs.
- `In RHDH:` a page called "Execution Environments" with two tabs under it.

**Navigation here is a UX journey decision.** Whether the Create entry is a tab,
a header action, a sidebar route or a deep link into the stock templates page
decides how often the person changes context. UX owns that call and engineering
implements it; the carrying and reversal cost of the chosen pattern is estimated
jointly and recorded (`4.1`).

So the seam UX was describing is the boundary between those two tabs. Everything
before it is a catalog list of the environments you have; everything after it is
a scaffolder template list. The person is reading one list and then another, and
what carries them across is a tab label. Recorded this way, "the flow feels
wrong" becomes something a reviewer can act on.

Read as a workflow-continuity case, this is exactly what the tree exists to
record. Engineering may reasonably propose `L1`: the stock templates page and
its nav item, unchanged. UX can reject it on context-switch grounds, because it
takes someone who pressed Create on a list of their environments to a page that
lists the whole product's templates. Both positions belong in `alternatives`,
and the rejection carries a UX sign-off against the `L1` line rather than a
preference stated in a meeting.

### A.2 Gate 1 — how far the stock surface goes

**L0.** The templates sub-page can be reconfigured, but in the release RHDH 2.1
pins (Backstage 1.54.9) the only configuration keys are `groups` and
`enableBackstageUi`.

- `Code:` `groups: [{ title, filter }]` on `sub-page:scaffolder/templates`, with
  each predicate written as `createZodV4FilterPredicateSchema()` from
  `@backstage/filter-predicates`.
- Not adequate: grouping files templates into named sections and puts the rest
  under "Other". It removes nothing, so the page still lists every template in
  the catalogue. What would remove them is a page-wide `templateFilter` value,
  which arrives as a configuration key in Backstage 1.55.0 — so on the release
  2.1 pins it is not available to us at all.

**L1.** The whole stock page with its stock nav item. This is engineering's
proposal, and it is the cheapest complete answer. Not adequate: it answers the
person who is browsing the product rather than the person who was already
looking at their execution environments and pressed a button there.

**L2.** One nested component is not the unit here: the Create tab is a whole
section, not a replacement card.

**L3.** Contribute into the stock templates sub-page rather than rebuilding it.

- `Code:` the contribution is the sub-page's `templateFilter` **input** — a
  `ScaffolderTemplateFilterBlueprint` supplying `useTemplateFilter`. Writing
  `groups: [...]` on the same sub-page is configuration, not a contribution, so
  it stays with L0 above.
- Not adequate: a `spec.type` predicate is serialisable, so `config.templateFilter`
  expresses it once the release carries the key. A module here would say what a
  value will say.
- What exists instead: `create/CreateContent.tsx` renders its own catalog-style
  list — `EntityListProvider`, `CatalogFilterLayout`, `EntityTypeFilter`,
  `TagFilterPicker`, `TemplateGroups` and `WizardCard` — filtered on `spec.type`
  containing `execution-environment`. That is a second template list, with its
  own filters and its own card, kept in step with the scaffolder by hand.
- Not free, either: the stock wizard only renders a template's form through the
  field widgets registered with it, and the generated EE templates use
  `ui:field: BaseImagePicker`, `CollectionsPicker` and `EEFileNamePicker`. Those
  are ours, mounted as `scaffolderFieldExtensions` in
  `workspaces/portal-core/packages/app/src/App.tsx` and exposed to RHDH from
  `workspaces/content-development/plugins/portal-scaffolder/app-config.janus-idp.yaml`.
  Deleting the tab does not delete the registrations, but it does leave the
  stock wizard as the only thing rendering them, so they have to keep working
  there — including on the collection fields, whose schema is the shape the
  picker was written against.

**Where that leaves the tree.** Grouping does not filter, so on 2.1 the stock
page cannot show only execution-environment templates. The Create tab's list
can, because it is ours — and that is the whole cost. The tab is L5 surface (a
bespoke list) inside an L4 page (a route and a nav item of ours), reproducing a
sub-page the product already ships.

**The cheap correction, stated honestly.** Delete the Create tab, keep the EE
page as the browse surface, and let its Create entry point open the stock
templates page with a group. The person lands on a page that also lists other
templates: that is the trade, and it is smaller than maintaining a second list.
An RHDH that carries the key can set `templateFilter` on the sub-page, but the
key is config on the page rather than on the entry point: the list narrows for
every visitor, so the trade moves rather than disappears. It is eliminated only
when the host can scope the filter to the entry point, which today it cannot;
until then the page-wide filter is recorded as a trade of its own, with its own
`experience_cost`.

### A.3 What the current implementation costs

- **Two definitions of "an execution environment template".** `CreateContent`
  filters on `spec.type` containing `execution-environment`; the stock sub-page
  would filter on the same field through a predicate. They drift independently.
- **A second template list.** Filters, empty state, grouping and the card are
  ours, so every scaffolder release is a review of whether they still match.
- **A page whose body is not a page.** `noHeader: true` plus `Header` and
  `HeaderTabs` from `@backstage/core-components` means we draw the shell
  ourselves, in MUI, inside a new-frontend-system page. That is the surface the
  drift check exists to freeze, and it is the largest one attached to this
  journey.

### A.4 A second record: the execution environment form fields

Removing the Create tab's template list does not answer the separate question of
what happens after a template is chosen. That is its own record, and the two
must not be folded into one "custom UI" story.

- **Job to be done:** choose an execution environment base image, and the
  related domain inputs, while completing the execution environment scaffolder
  form. Not "browse or pick which template card to run", which is record A.
- **Mechanism:** scaffolder form field extensions — `FormFieldBlueprint` and the
  template's own `ui:field` references, as in `BaseImagePicker`,
  `CollectionsPicker` and `EEFileNamePicker` — mounted on the stock wizard host.
- **Policy:** these domain pickers may stay `Keep`, as custom components, until
  stock primitives exist for them. Registering them as extensions reduces the
  plumbing; it does not remove the domain UX.
- **Out of scope here:** removing the duplicate list does not replace this
  record, and this record does not justify keeping the list.

## Appendix B — APME quality workflow

The other end of the range. This one carries a region of bespoke UI — and the
interesting part is that most of its surface was never justified by a missing
shape.

For the execution environment template form fields — base image selection and
the rest — see `A.4`. They are not this appendix's subject, and the two records
must not be read as one.

### B.1 The journey, and the shape that is genuinely absent

APME scans a repository, pauses for a choice, reviews findings and proposed
fixes, then commits. The steps are choose a project, start a check, review
findings, review per-file proposals, approve, publish.

Choosing a project is Catalog. Starting a check is a scaffolder form, and
progress is a task. The review workbench — findings, per-node proposals, diffs,
approval gates — has no native surface. Nothing in RHDH performs that shape, and
it is the kind section 2.4 names as the exception: a review workbench with
side-by-side diffs.

The exception is granted, and it is granted for that region. Restated plainly:
**granted** for the review workbench — findings, per-node proposals, diffs and
approval gates; **not granted** for the tab it sits in, the page hosting the
tab, the lists beside it, the settings, or the repository field in a template.

### B.2 What the exception does not buy

The tab it sits in, the page hosting the tab, the lists beside it, the settings,
the repository field in a template. Those are native shapes. In the Portal
plugin they were largely built as bespoke surfaces anyway: 40 files importing
`@material-ui`, 11 on `@backstage/core-components`, eight on PatternFly and none
on `@backstage/ui`, with several rendering through the `compatWrapper` bridge
that mounts an old-style component inside a new-frontend-system extension. That
is migration debt rather than a missing shape, and the two are easy to confuse
when a plugin is written quickly. Read this section as a debt inventory, not a
precedent: every item is a shape the product already performs and was built
anyway.

### B.3 The constraint that shaped the kit

One visual package serves two hosts: the native APME single-page app and the
Portal, shipped once as `@apme/ui-workflow`. Sharing a visual package across
both meant PatternFly, which is what the native app already used. That is
defensible inside one codebase and wrong for this host, because it makes RHDH
adopt a second kit in order to consume someone else's reuse.

The bill is visible in the code. A hook reads the theme from `@material-ui/core`
and toggles a PatternFly class on `document.documentElement`, with refcounting,
so that PatternFly tokens follow Backstage dark mode. It exists only because two
kits meet, and it stops working the day RHDH stops providing a MUI theme.

Read historically, this is context, not a pattern to extend. `1.D` states the
rule for new work: PatternFly is not part of the RHDH visual language, and it
survives only where an exception like this one is recorded and narrowed.

### B.4 A missing slot, worked around locally

The Portal needed one control beside "View pull request". The shared component
exposed no input for it, so the Portal forked the panel — 231 lines — and
located the control by querying the rendered markup for a pull-request link,
falling back to matching button text. The comment in the code says to replace
the query once the upstream input exists.

That is section 2.3's missing slot, and the workaround is what such a workaround
costs: it reads the DOM of a component it does not own, and it breaks when that
markup changes. The upstream ask was cheap by comparison.

**Filing stream:** the input request belongs with the package's authors in
`ansible/apme`; the fork is Portal debt in this repository. Neither is a
Backstage or RHDH ask, which is why the field names a repository and not only an
organisation.

### B.5 Where it is now

The exception is being narrowed rather than defended. The package exposes a
`headless` entry — controller, transport, state — with no presentation and no
CSS, which is the seam that makes a presentation swap possible at all. A newer
plugin in the APME repository uses it that way: headless for behaviour,
`@backstage/ui` for chrome, PatternFly confined to the workflow body, and its
views exposed as separate entry points (`./workflow`, `./findings`,
`./activity`, `./dependencies`).

The plugin in this repository has not got there yet. It imports `OperationPanel`
from the package root, so it renders the PatternFly panel, and it forks that
panel to place its own host action beside the pull-request control.

What remains on PatternFly is chrome — cards, buttons, alerts, labels, form
controls — rather than the parts that are genuinely custom. The diff view and
the dependency graph are already kit-independent.

### B.6 What the levels look like when they diverge

- **Journey:** L3. One tab inside an entity page, and one action beside it.
- **Surface:** L5. Bespoke components for the workbench region, and for a time
  the surrounding plugin as well.
- **Packaging:** L6. Its own repository, its own release, consumed as a tarball.

One level cannot say this. It is why the record carries `level` and
`custom_surfaces` separately, and it is why the tree is applied per region: a
change can contribute into someone else's page and still carry a bespoke region
inside it.

## Appendix C — Stock primitives and constructs, as of RHDH 2.1

Reference rather than argument. Everything here is versioned: RHDH 2.1 pins
`@backstage/ui` 0.17.1, and the component list below was read from that
published package, not from `main`. Regenerate it when the pin moves; a list
like this is only worth having while it is true.

One honest note before the tables: RHDH 2.1 imports `@backstage/ui` in a single
file, so most of these components do not yet appear in the product's own pages.
That is a fact about adoption, not about availability: they are supported
in 2.1. The middle column says what a component is for, not where you can see it
today.

### C.1 Primitives

| Component            | Use it for                                               | You change it with       | Carrying cost |
| -------------------- | -------------------------------------------------------- | ------------------------ | ------------- |
| `Accordion`          | progressive disclosure of related sections               | props, theme values      | none          |
| `Alert`              | inline status message: info, success, warning, danger    | props                    | none          |
| `Avatar`             | a person or entity image, with initials as fallback      | props                    | none          |
| `Badge`              | a small count or status marker                           | props                    | none          |
| `Box`                | an unstyled container for spacing, background, border    | props                    | none          |
| `Button`             | the primary action on a surface                          | props                    | none          |
| `ButtonIcon`         | an icon-only action                                      | props                    | none          |
| `ButtonLink`         | a link styled as a button                                | props                    | none          |
| `Card`               | a grouped block of content with a title and footer slots | props                    | none          |
| `Checkbox`           | one independent yes/no choice                            | props                    | none          |
| `CheckboxGroup`      | several independent choices, labelled as a set           | props                    | none          |
| `Combobox`           | a text input with a filtered suggestion list             | props                    | none          |
| `Container`          | a max-width wrapper for page content                     | props                    | none          |
| `DatePicker`         | a single date                                            | props, theme values      | none          |
| `DateRangePicker`    | a start and end date                                     | props, theme values      | none          |
| `Dialog`             | a modal for confirmation or detail                       | props, theme values      | none          |
| `FieldLabel`         | the label above a form field                             | props                    | none          |
| `Flex`               | one-dimensional layout: row or column, gap, alignment    | props                    | none          |
| `FullPage`           | a full-height page shell                                 | props                    | none          |
| `Grid`               | two-dimensional layout                                   | props                    | none          |
| `Header`             | a page header with title, description and actions        | props, theme values      | none          |
| `Link`               | a text link                                              | props                    | none          |
| `List`               | a bulleted or numbered list                              | props                    | none          |
| `Menu`               | a dropdown of actions                                    | props                    | none          |
| `NumberField`        | a numeric input                                          | props                    | none          |
| `PasswordField`      | a masked input                                           | props                    | none          |
| `PluginHeader`       | a page header that carries plugin context                | props, theme values      | none          |
| `Popover`            | anchored content that floats over the page               | props                    | none          |
| `RadioGroup`         | one choice from a small set                              | props                    | none          |
| `SearchAutocomplete` | a search input with suggestions                          | props                    | none          |
| `SearchField`        | a search input                                           | props                    | none          |
| `Select`             | one choice from a known list                             | props                    | none          |
| `Skeleton`           | a placeholder while content loads                        | props                    | none          |
| `Slider`             | a number chosen by dragging                              | props                    | none          |
| `Switch`             | an immediate on/off toggle                               | props                    | none          |
| `Table`              | tabular data, with sorting and row selection             | props, theme values, CSS | medium        |
| `TablePagination`    | paging controls under a table                            | props                    | none          |
| `Tabs`               | switching between sibling views                          | props, theme values      | none          |
| `TagGroup`           | a set of tags, optionally removable                      | props                    | none          |
| `Text`               | body and heading text with variants                      | props                    | none          |
| `TextAreaField`      | a multi-line text input                                  | props                    | none          |
| `TextField`          | a single-line text input                                 | props                    | none          |
| `ToggleButton`       | a button with a pressed state                            | props                    | none          |
| `ToggleButtonGroup`  | a segmented control                                      | props                    | none          |
| `Tooltip`            | a short hint on hover or focus                           | props                    | none          |
| `VisuallyHidden`     | content for assistive technology only                    | nothing to change        | none          |

**Cost is a property of how you change a component, not of which one you pick.**
Every row above can be changed three ways, and they cost different amounts:

| Way                | What it means                                                                | Carrying cost |
| ------------------ | ---------------------------------------------------------------------------- | ------------- |
| props              | you pass what the component already accepts                                  | none          |
| theme values       | colour, spacing and type from the theme, applied to every instance           | none          |
| `className` or CSS | you own the look from that point on: it is a custom component, and it drifts | medium        |
| your own component | you replace it rather than change it                                         | high          |

The step from theme values to CSS is the one that matters. Above it, the
component is still upstream's and the drift check leaves you alone. Below it,
you are revalidating a look on every release, and no check will remind you.

**A token is the platform's name; a variable we invent is ours.** Setting a
theme value the platform already names is free — it puts nothing of ours into
the next release, and it survives an upgrade by construction. Inventing a value
the theme does not name is not free: we own the name, we reconcile it when the
theme gains one of its own, and it belongs in the portal layer (`portal-core`)
rather than in a plugin, so that one change reaches every surface instead of
one.

### C.2 RHDH constructs

What you attach to, rather than what you draw with. These are the surfaces from
section 1.C, and the cheapest way to change each.

| Construct                 | You change it by                                                  | Carrying cost |
| ------------------------- | ----------------------------------------------------------------- | ------------- |
| App shell and sidebar     | `NavContentBlueprint`, or the page's own title and icon           | low           |
| Page                      | `withOverrides` on the owning plugin: title, icon, path           | none          |
| Sub-page                  | its configuration, for example `groups` on the templates sub-page | none          |
| One nested component      | `SwappableComponentBlueprint`, where the owner offers one         | low           |
| Theme and language        | `ThemeBlueprint`, `IconBundleBlueprint`, `TranslationBlueprint`   | low           |
| A new page of stock parts | `PageBlueprint` composed from the primitives above                | medium        |
| A copy of a stock page    | forking it into our own plugin                                    | high          |

For how to attach a contribution to a surface you do not own — an entity tab,
card, action, catalog column or form field — see Appendix D, which names the
blueprint for each and the two layers that provide them.

Two of these deserve a second look. **Swap before fork**:
`SwappableComponentBlueprint` exists so a host can replace one nested component
without owning the page, and it is the only replacement the owning plugin
promises to keep working. **A new page of stock parts** is not expensive because
of the components; it is expensive because of the route, the nav item and the
tests that come with it.

The **Sub-page** row is not an upstream-only construct. Sub-pages are
first-class in RHDH 2.1's new frontend system, and the stock pages above are
shipped inside RHDH even where Backstage authored them: authorship decides who
accepts a fix, not what the product supports (`1.B`).

### C.3 Regenerating this appendix

- The primitive list comes from the published package: RHDH's pin in
  `packages/app/package.json`, then `@backstage/ui`'s published contents.
- The construct list comes from the alpha extensions in `backstage/backstage`
  and `redhat-developer/rhdh`, plus the extension points this repository already
  consumes.
- Both lists are checked in the same way as the drift baseline: regenerate,
  diff, commit. If the diff is large, that is the release note.
- A pin move also revalidates every open decision record whose
  `revalidation_surface` cites a primitive here. The appendix and the records go
  stale together, so they are refreshed together.

### C.4 Pages and sub-pages, by example

Examples, not an inventory. These are the ones a contributor meets first; the
full set is larger and changes between releases.

| Page               | Route                | Note                                                                      |
| ------------------ | -------------------- | ------------------------------------------------------------------------- |
| Catalog            | `/catalog`           | stock, present in every deployment                                        |
| Software Templates | `/create`            | stock, retitled "Self-service" by RHDH                                    |
| Search             | `/search`            | stock                                                                     |
| Settings           | `/settings`          | stock, with General, Authentication Providers and Feature Flags sub-pages |
| Docs               | `/docs`              | stock                                                                     |
| Notifications      | `/notifications`     | stock — a persistent inbox, not a toast (`1.C`)                           |
| Home               | `/home`              | replaced in RHDH by the dynamic home page                                 |
| X2Ansible          | `/x2a`               | ours, in `rhdh-plugins`                                                   |
| Orchestrator       | `/orchestrator`      | ours, in `rhdh-plugins`                                                   |
| Bulk import        | `/bulk-import`       | ours, in `rhdh-plugins`                                                   |
| Adoption Insights  | `/adoption-insights` | ours, in `rhdh-plugins`                                                   |
| Extensions         | `/extensions`        | ours, in `rhdh-plugins`                                                   |

Sub-pages worth knowing: Software Templates has `templates`, `tasks`, `actions`,
`edit` and `templating-extensions`; Settings has `general`, `auth-providers` and
`feature-flags`. Every one of those is a place your content might belong, and
the choice between them is the journey question in section 2.4.

**Going deeper.** Four steps, in the order that answers a real question:

1. **What does a given host actually have?** Two sources, and configuration
   alone under-reports. Read the `app.extensions` and dynamic-plugin entries,
   then read the statically registered features in
   `createApp({ features: [...] })` — RHDH mounts Catalog and Search that way
   without listing them in configuration. Together they are the list that
   matters for a deployment.
2. **What does a package offer?** Search its source for `PageBlueprint.make(`,
   `PageBlueprint.makeWithOverrides(`, `SubPageBlueprint.make(` and
   `SubPageBlueprint.makeWithOverrides(`. The last of these is easy to miss and
   is how RHDH re-declares the Scaffolder page. The extension id defaults to
   `page:<pluginId>` and `sub-page:<pluginId>/<name>`; `path` is the route and
   `title` is the nav label.
3. **Who authored it?** Three answers, and authorship is not the same as what
   the product supports:
   - **Backstage-authored sub-pages**, shipped inside RHDH and native to the new
     frontend system: Software Templates' `templates`, `tasks` and `actions`.
   - **RHDH-authored pages** in `redhat-developer/rhdh-plugins`: mostly pages
     today, with few sub-pages in that monorepo's inventory.
   - **Portal-authored** pages and sub-pages in `@ansible/*`.

   Sub-pages may be Backstage-authored and still be supported by RHDH. File
   slot and primitive gaps with the authoring stream; file wiring with the host
   configuration.

4. **What about tabs?** Entity page tabs are a separate list: search for
   `EntityContentBlueprint` and `EntityDetailTabBlueprint`. They are not pages
   and do not appear in any route list.

Upstream is an authorship word, not a support word: a construct can be
upstream-authored and still be supported and shipped in RHDH.

Two cautions. Search results are a floor, not a total: pages are occasionally
declared indirectly, and a code search is capped. And a page existing in a
package is not the same as it being enabled in a deployment, which is why step 1
comes first.

### C.5 Where each level is visible

Nobody publishes a rendered catalogue of stock surfaces, so the reuse levels are
not equally visible. Knowing which ones are is the difference between "there is
nothing to reuse" and "nobody showed me it".

| Reuse level | Where you can see it                                      |
| ----------- | --------------------------------------------------------- |
| L0          | A running deployment, in its `app.extensions` config      |
| L1–L2       | A running deployment only; the host composes them         |
| L3          | Storybook, partly: the widget, never the host it lands in |
| L4          | The `Recipes/` and `Guidelines/` stories, partly          |

Two consequences. The storybook renders, so it is the default way to answer
"what could this look like?" — and it answers with a lower level. And the
surfaces that are cheapest to reuse are the ones with no rendering at all, which
makes "nothing suitable exists" the likely conclusion of anyone reading only the
gallery. A record that starts at L4 is therefore worth a sentence on what it was
compared against: the surfaces in `C.4`, not the components in the gallery.

The fix is a tour rather than an argument: a running host with the plugins a
deployment actually mounts, walked page by page, is the only artifact that shows
L1 to L3 at all.

## Appendix D — Which blueprint expresses this contribution?

This appendix answers one question: for the thing you are adding, which
extension blueprint expresses it, and what does that commit you to?

A blueprint determines **attachment**, never **appearance**. Every row below
says where a contribution lands in the extension tree and nothing about what it
looks like; that is the surface axis in section 2.1, decided separately.
Blueprint names are proper names and appear bare here; section 1.A defines the
construct.

Two layers provide these, and the choice is not stylistic. The Portal's own
extension API (`@ansible/portal-extension-api/alpha`) attaches every
contribution to one shared extension point, with an input per kind of
contribution, and a contribution never supplies a route — the host owns
navigation. Upstream Backstage declares a separate extension point per surface.
Use the Portal blueprint when contributing to the Automation Portal and the
upstream blueprint when contributing upstream. What a blueprint name proves is
narrow: attachment to that layer's extension point. It proves nothing about the
loader's contents, and a `PageBlueprint` over a hand-written screen is still a
custom surface (`2.1`). Record what it proves and what it does not. Where a
column says `none`, that layer does not offer the construct, and section C.2
gives the workaround.

### D.1 Contributing into a surface you do not own — L3

These sit at L3. You are a module, not a host: you add to someone else's surface
without owning its page. Carrying cost is your contribution, plus revalidating
it against a host that can change underneath you.

| What you contribute            | Portal                         | Upstream                         |
| ------------------------------ | ------------------------------ | -------------------------------- |
| A tab on an entity page        | `EntityDetailTabBlueprint`     | `EntityContentBlueprint`         |
| A card on an entity page       | `EntityOverviewCardBlueprint`  | `EntityCardBlueprint`            |
| An action on an entity page    | `EntityActionBlueprint`        | `EntityContextMenuItemBlueprint` |
| A tab on the Catalog page      | `CatalogTabBlueprint`          | none                             |
| A column in the Catalog table  | `CatalogTableColumnBlueprint`  | none                             |
| A header action on the Catalog | `CatalogHeaderActionBlueprint` | none                             |
| An action on one Catalog row   | `CatalogItemActionBlueprint`   | none                             |
| An item in the profile menu    | `AppProfileMenuItemBlueprint`  | none                             |
| A field in a template form     | `ScaffolderFieldBlueprint`     | `FormFieldBlueprint`             |
| A workflow in the create flow  | `ScaffolderWorkflowBlueprint`  | none                             |
| A widget on Home               | none                           | `HomePageWidgetBlueprint`        |
| A button in the app header     | none                           | `PluginHeaderActionBlueprint`    |
| A search result item           | none                           | `SearchResultListItemBlueprint`  |
| Nav content beyond the page    | none                           | `NavContentBlueprint`            |
| Translations                   | none                           | `TranslationBlueprint`           |
| Icons                          | none                           | `IconBundleBlueprint`            |

A Catalog column is the clearest `none` in the table: upstream has no blueprint
for it, and customises columns by replacing the `page:catalog` extension — which
is a feature override of a page you do not own, and carries accordingly.

An entity tab is not a sub-page, and the difference is not routing: both have an
address. A tab's address is relative to one entity, inside a page you do not
own. A sub-page is a routed child of a page you do own. If you want your own nav
item, you have left D.1.

### D.2 Creating a surface — L4 and above

| Blueprint                     | What it makes                      | Lowest level |
| ----------------------------- | ---------------------------------- | ------------ |
| `PageBlueprint`               | A page with a route and a nav item | L4           |
| `SubPageBlueprint`            | A routed child of a page           | L4           |
| `SignInPageBlueprint`         | The sign-in surface                | L4           |
| `SwappableComponentBlueprint` | A replaceable rendering            | L2           |
| `ApiBlueprint`                | A service                          | L4           |
| `ThemeBlueprint`              | Design values for the whole app    | L5           |
| `RouterBlueprint`             | The app's router                   | architecture |

"Lowest level" is a floor, not a verdict. A `PageBlueprint` whose loader returns
stock components is L4; the same blueprint over a bespoke screen is L5. The
blueprint cannot tell you which, which is D.3.

### D.3 What the code tells you, and what it cannot

Composition is visible in code; appearance is not. That gives two independent
lower bounds, each checkable by grep:

- **From composition.** `createFrontendModule` with only D.1 blueprints means
  _at least_ L3. A `PageBlueprint` or `SubPageBlueprint` with a **new**
  extension id and path means _at least_ L4.

  Keeping the id and route is not enough for L0, because two override forms
  look alike and are not. `Blueprint.makeWithOverrides({ inputs, factory })`
  starts from the blueprint's own inputs plus what you declare, so it does
  **not** carry the inputs the page you are replacing had declared: grep the
  diff for `inputs:` and compare it with the original.
  `extension.override({ params })` merges the existing inputs (`bindInputs` in
  `createExtension.ts`), so it cannot drop them, but it replaces the params,
  which must be restated in full. RHDH's rename uses the first form and is L0
  only because the `inputs` block is reproduced (Appendix E). A
  `withOverrides(` that swaps an extension's loader or behaviour is a slot
  workaround, and wants an upstream issue.

- **From imports.** The non-BUI imports counted by the drift check give a floor
  on the custom components. They say nothing about which surfaces those
  components sit in.

Neither is a decision, and together they bracket one. A record claiming L3 while
the diff contains a `PageBlueprint` is wrong in a way anyone can check. A record
claiming no custom component while the diff imports `@material-ui/core` is wrong
the same way.

Nothing reads blueprint usage automatically today: the advisory drift check
counts imports, not composition. So this section describes a **reviewer step**,
not a gate. Grep the diff for the names in D.1 and D.2, and send back a record
whose `level` sits below what the diff shows. The bottom of the bracket is
mechanical; the judgement above it is what the record is for.

## Appendix E — L0 in shipped code: RHDH renames the scaffolder page

The cheapest level has a real example, and it is not ours. RHDH ships the stock
scaffolder plugin and wants its page called "Self-service"; upstream hardcodes
"Create". The user-visible change is a title and an icon.

- `Code:` `packages/app/src/modules/scaffolder/index.tsx` in
  `redhat-developer/rhdh`, added in `82caca3` for RHDHBUGS-3676.

```tsx
const scaffolderPage = PageBlueprint.makeWithOverrides({
  inputs: {
    formFields: createExtensionInput([
      FormFieldBlueprint.dataRefs.formFieldLoader,
    ]),
  },
  factory(originalFactory) {
    return originalFactory({
      path: '/create',
      title: 'Self-service',
      routeRef: createRouteRef({ aliasFor: 'scaffolder.root' }),
      icon: <CreateComponentIcon fontSize="inherit" />,
    });
  },
});

export const rhdhScaffolderPlugin = scaffolderPlugin.withOverrides({
  title: 'Self-service',
  extensions: [scaffolderPage],
});
```

**Why this is L0 in effect.** The extension id is unchanged — RHDH's own test
asserts `getExtension("page:scaffolder")` — as are the `/create` path, the
`formFields` input, and the absence of a loader. Only the title and the icon
differ, and the route ref alias keeps other plugins' links resolving after the
re-declaration.

**None of that is inherited.** `originalFactory` runs the _blueprint's_
factory with the params RHDH passed; it does not clone the stock page. RHDH
reproduces the stock declaration field for field — the path and route ref in
the params, the `formFields` input in `inputs`, and no `loader` — and the level
is L0 only because the copy is faithful. Drop the `inputs` block and the page
loses every form-field extension; pass a `loader` and its sub-pages stop
rendering as tabs (`4.4`). That is the mechanism `F.3` reports from the other
direction, where RHDH's catalog re-declaration drops the `filters` input and has
to pass `CustomCatalogFilters` as a prop instead.

**Why it is an override rather than configuration.** Upstream hardcodes the
title, so there was no configuration key to set. The mechanism is a
re-declaration; the effect is a label. That is the distinction L0 turns on, and
the reason `D.3` cannot use "a `PageBlueprint` appears in the diff" as its test.

**What it costs.** One label, plus tracking the upstream page's inputs: if
Backstage adds an input to `page:scaffolder`, RHDH's copy must declare it or
nothing attaches to it. Small, but not zero, and it is the kind of cost a
record makes visible.

The extension-level `override({ params })` merges the existing inputs
(`bindInputs` in `createExtension.ts`), so it would not lose them; it replaces
the params instead, which are restated in full either way. RHDH re-declares, so
the `inputs` block is kept in step by hand — which is the cost above, and the
reason the next section's catalog fork loses `filters` (`F.3`).

## Appendix F — Four list pages, one archetype

The case where a workaround is justified and temporary at the same time, and
where the justification is a gap upstream rather than a preference here.

Four mocks, one shape: a catalog list, an execution environment list, a
collection list and a git repository list. Three of the four exist in this
repository today; the fourth is the archetype's own gallery entry. What is new
is not the surface but the implementation: one list, parameterised by columns,
filters, page size and tabs, instead of four.

### F.1 What the four have in common

Subtract what varies — columns, filter set, page size, tabs — and what remains
is identical in all four: a filter panel on the left, a search field above the
table, a table, a star and an overflow menu per row, and pagination beneath.
Four instances of one component with four parameters.

And three are already ours:

- Collections mounts `EntityListProvider`, `CatalogFilterLayout` and
  `UserListPicker`, and already carries the latest-version checkbox —
  `workspaces/content-management/plugins/automation-content/src/components/CollectionsCatalog/CollectionsListPage.tsx`.
- Git Repositories already declares its `CI Activity` tab —
  `components/GitRepositories/GitRepositoriesPage.tsx:93`.
- Execution Environments is `page:ee` with `EETabs`, recorded in Appendix A.

So the level is unchanged: three `L5` pages become one `L5` archetype. What
changes is how it is carried, not necessarily how much — the scaffolding an
`L5` page needs (table, pagination, filters, route) is built once instead of
four times, and a page can retire on its own while the archetype stays until
the last one goes. The behaviour each page defines, its cells and action menus,
is carried either way. What the change buys is retirement, not a smaller page,
and that is the argument a reviewer should hold on to.

The fourth mock — the one labelled "Blueprint", with a Catalog tab and an
Activity tab — is the archetype displayed on itself. It is a gallery entry, not
a page we ship, and it should not be read as a request for a second catalog.

### F.2 The stock page: two inputs, four closed surfaces

`page:catalog` accepts exactly two contributions and exactly two config keys
(`plugins/catalog/src/alpha/pages.tsx`):

- inputs — `filters` (any React element) and `exportConfig`;
- config — `pagination` (`true`, or `{ mode, limit, offset }`) and
  `exportSettings`.

Everything else the mocks are built from is closed:

| Mock element                     | Surface | Why                                                      |
| -------------------------------- | ------- | -------------------------------------------------------- |
| Filter panel, search, pagination | open    | `filters` input; `pagination` config; stock toolbar      |
| Personal, Tags, Owner, Kind      | open    | stock filter extensions in `alpha/filters.tsx`           |
| A checkbox filter                | open    | the `filters` input takes any element, not only a picker |
| Columns                          | closed  | `columns` is a prop on `CatalogTable`, not an input      |
| Row actions                      | closed  | `actions` is a prop on `CatalogTable`, not an input      |
| Sub-page tabs                    | closed  | tabs render only for a page with no loader               |
| Row aggregation                  | closed  | needs a predicate over the result set; the page owns it  |

Three of those deserve their evidence:

- **Columns.** `CatalogTable` takes `columns` and `actions` as props
  (`components/CatalogTable/CatalogTable.tsx`), defaulting to Name, Description,
  Tags, System, Owner, Type and Lifecycle. The page's loader hardcodes
  `<CatalogTable />` and passes neither.
- **Tabs.** `PageBlueprint` renders tabs only in the branch where a page
  supplies no `loader` (`packages/frontend-plugin-api/src/blueprints/PageBlueprint.tsx`).
  That is why `scaffolderPage` declares none and its sub-pages appear as tabs,
  and why the catalog page cannot host one.
- **Aggregation.** Our catalog emits one entity per owning execution
  environment, per collection, per version — `OCIRegistryEntityProvider.ts:657`
  scopes the entity name by environment for exactly that reason. "Show latest
  version only" is therefore a dedupe across rows, not a filter. See `F.4`.

So the stock page is configurable or replaceable, with nothing in between. That
gap is the whole of the justification for F.5.

### F.3 RHDH hit it too, and what the fork cost

RHDH re-declares the page to add one column (`Created At`) and an OR-logic tag
picker: `packages/app/src/modules/catalog/index.tsx` in
<https://github.com/redhat-developer/rhdh>, with `createdAtColumns.tsx` and
`CustomCatalogFilters.tsx` beside it. The column func is one line of
composition — `[...CatalogTable.defaultColumnsFunc(ctx), { title, customSort,
render }]`. The page is fifteen lines.

Two things about that are worth recording, because both are arguments.

The first is that RHDH could do it at all only because RHDH is the app: it owns
`packages/app`. A portal delivered on top of RHDH consumes the app, and an
override there replaces RHDH's declaration rather than adding to it.

The second is the cost nobody prices. RHDH declares the page with
`PageBlueprint.make`, not with `CatalogPageBlueprint.makeWithOverrides`. The
`filters` input belongs to `catalogPage`, not to `PageBlueprint`, so the
replacement page has no such input — which is why `CustomCatalogFilters` is
passed as a prop. The stock filter extensions in `alpha/filters.tsx` no longer
attach to anything, and neither does any third-party filter contribution aimed at
`page:catalog`. A re-declaration does not copy a page's extension points; it
deletes them.

The asymmetry is worth stating in one line, because it explains why the list
pages are where the pressure lands. The entity detail page takes contributions
through four inputs — `headerLayouts`, `headers`, `contents`,
`contextMenuItems` — with blueprints for tabs, cards, headers, context menus and
icon links. The entity list page takes one. The most extensible part of the
platform is the part these four mocks do not touch.

### F.4 The gap, and where it is filed

**Gap:** a slot. `page:catalog` needs two more inputs — a columns contribution
and a row-actions contribution — and its tabs need the restructure, not an
addition.

**Filing stream:** Backstage upstream. RHDH does not define the catalog page, it
re-declares it; filing there would bounce to the same place. RHDH is a consumer
of the fix and should delete its fork when the inputs land.

**Upstream issues:** two, because the fixes land in different places and one
issue cannot be triaged as both.

- `backstage/backstage#33438` — columns and actions on `page:catalog`, titled
  "Add extendable columns and actions for catalog page". Open since March 2026,
  labelled `type:suggestion` and `needs:triage`, with no assignee and no
  milestone. It describes this case closely enough that a second issue would
  have been a duplicate, so this repository added its evidence to that thread
  instead. Two pull requests have attempted it and neither merged: `#34350`, a
  `v2` catalog page on the `@backstage/ui` Table with a `CatalogColumnBlueprint`
  (25 files, +1902/−18), and `#34397`, a narrower `CatalogColumnBlueprint` with a
  `columns` input (14 files, +974/−7). The shape is agreed in outline; the
  blocker is design sign-off, not demand.
- `backstage/backstage#36767` — a page with a `loader` silently ignores attached
  sub-pages, with the catalog consequence and the loader-less restructure
  spelled out. Filed separately because it is `frontend-plugin-api` behaviour
  rather than a catalog input: the reviewers differ, the fix differs, and a
  second issue costs nothing while a misplaced fix costs a review cycle.

Both are untriaged, which is the honest state of this record's exit. An issue
that has not been triaged is a door, not a plan.

**The shape of the ask,** which is small and has an in-tree template:

- a `columns` input on `page:catalog`, fed by the `CatalogColumnBlueprint` that
  `#34397` already proposes, attached the way `CatalogExportConfigBlueprint` is
  in the same file — `attachTo: { id: 'page:catalog', input: 'exportConfig' }`;
- the same treatment for row actions, as an `actions` input, which no pull
  request has attempted yet;
- drop the catalog page's `loader` and make the list its first sub-page, which
  is the structure `scaffolderPage` already uses. Tabs then work, and the list
  becomes a sub-page anything else can sit beside. This one is filed as `#36767`
  rather than grouped with the other two, because it is page structure and not a
  catalog input.

**Not part of this ask:** "show latest version only". That is a data-shape
question wearing a filter's clothes. Either the catalog emits one entity per
collection with versions as children, or the list aggregates — and aggregating
on the client is the one thing a stock table structurally cannot do. It belongs
with the content model, not with this record, and it decides whether the
checkbox is needed at all.

### F.5 The record

The record for the archetype. Each of the three shipped pages keeps its own
record for its journey; this one is what they cite for the level, the gap and
the upstream issue.

- **Job to be done:** find the thing of a known type — a collection, an
  execution environment, a repository — among many of that type, and open or act
  on it. Entered from a sidebar entry per type.
- **Workflow continuity:** one surface plus configuration. Filtering, searching
  and paging happen in place; the only hop is into a row's detail page, which is
  the stock entity page.
- **Navigation:** one sidebar entry per type, and the tab labels under it. UX
  owns the grouping; this change adds no route and removes none, which is why
  `experience_cost` is about the labels rather than the page.
- **Business fit:** in scope. It reduces code we own, which is the objective
  the portal adoption is measured against, rather than adding to it.
- **Experience cost:** no new nav pattern and no new entry point. The cost of
  the grouping is carried by the sidebar decision, not by this record.
- **Architecture:** NFS, registered through an extension blueprint, yes;
  `createPortalCatalogPage` supplies our own content, so a stock loader, no.
- **Level:** L5 — a page composed from stock primitives, with bespoke cells and
  action menus inside it. Section 4.1 records the highest level any part
  occupies, so the cells set the level; the page, the table, the filter panel,
  the search and the pagination are not ours, and `custom_surfaces` says where
  the bespoke part actually sits. The change does not move the level, and it is
  not a saving in the total: four bespoke list implementations become one
  composed page, so the table, pagination and filter scaffolding is built once
  rather than four times, while the cells and action menus are still carried.
- **Alternatives, cheapest first.** Each line carries the artifact `2.2` asks
  for, not only the reason:
  - L0 — configure the stock catalog page: `pagination` and the filter set. Not
    adequate: stock columns, no row actions, no tabs.
  - L1 — the stock page with a kind filter, which is the closest thing to "a
    list of things of a type". Not adequate for the same reason, and it collapses
    three destinations into one.
  - L2 — reuse the stock sub-page, or swap the one nested component. The swap is
    `CatalogTable`'s `columns` and `actions`; the page's loader does not expose
    them. Blocked by the page, not by the component.
  - L3 — contribute into `page:catalog`. Filters work today; columns and actions
    have no input (`F.2`).
  - L4 — compose the page from stock primitives alone. Not adequate: the columns
    and row actions are what the page exists for, and stock primitives cannot
    express them.
  - L5 — a page with bespoke cells and action menus. Chosen: one composed page
    replacing four implementations. The current state is the same level, with
    four lists rather than one.
  - L6 — a new plugin. Proposed by nobody: each page already has a home plugin.
- **Custom surfaces:** the Collections, Execution Environments and Git
  Repositories routes; four per-page list implementations, each with its own
  table and pagination; and per page, the cell renderers and action menus.
- **Revalidated per release:** today, the three routes, the four list
  implementations, and the cell renderers, against the catalog and BUI
  packages. Under the archetype, one composed page — its cells and action
  menus — plus the three routes until the tabs restructure lands. What goes is
  duplicate scaffolding, not the per-page behaviour: each page's columns and
  actions are still reviewed every release, so this is not a lower total, only
  not paying for the same table and paginator four times over. Retirement is
  per page: the archetype, and RHDH's fork with it, lasts until the last page
  retires.
- **Reversal cost:** medium. Three routes and three nav items, with bookmarks
  behind them; moving off them again breaks URLs rather than code.
- **Gap:** slot — `tableColumns` and `tableActions` inputs on `page:catalog`,
  and the loader-less restructure for tabs.
- **Custom kind:** Platform-gap custom (the list implementations exist because
  `page:catalog` lacks column and action inputs).
- **Filing stream:** Backstage upstream, with RHDH as the consumer that should
  delete its fork.
- **Upstream issue:** `backstage/backstage#33438` for columns and actions, and
  `#36767` for the sub-page restructure. `#33438` is untriaged and unowned: open
  since March 2026, no assignee, two pull requests attempted and closed unmerged.
  `#36767` has been triaged and deferred: on 19 November the maintainers said the
  current behaviour is intentional, that a change would likely be breaking this
  soon after 1.0, and that work on it should wait. Neither lands without a merged
  pull request rather than more agreement. That makes the exit a commitment of
  ours, not a wait on someone else — `F.6` prices it, and the priority call
  between that work and this workaround's carrying cost is not made by this
  record.
- **Justification:** the page is ours only for the columns, actions and tabs
  `page:catalog` does not expose; when those inputs land, the archetype collapses
  into configuration and a column contribution, and RHDH's fork collapses with
  it.

### F.6 The exit

This appendix is written to be deleted from. The issues to watch are
`backstage/backstage#33438` for columns and actions and `#36767` for the tab
structure; `#34397` is the pull request shape that would satisfy the first. An
upstream merge is not the removal trigger on its own. The record is reassessed
at each RHDH release point rather than waiting on an upstream event, and three
conditions must hold together: the `columns` input and a loader-less catalog
page are adopted upstream; they are available in a supported RHDH release; and
they are validated here against the columns, actions, filters and migration
behaviour this record commits to. When all three hold, three things happen
together:

- the four list implementations are replaced by configuration on the stock page
  plus a columns contribution, and `custom_surfaces` drops to the cells;
- RHDH's re-declaration in `packages/app/src/modules/catalog` is removed, and
  its filter input comes back with it;
- every page that adopted the archetype is a candidate to move back to `L3` —
  configuration on the stock catalog page plus a columns contribution, which is
  the point at which the mocks become configurations. The cells stay ours, so on
  `4.1` the record's level is still set by them until they go too.

**What the exit costs us.** The deletion is not one component. Four live
surfaces have to go: `CollectionsListPage.tsx` (652 lines),
`RepositoriesTable.tsx` (556), `EEImagesPage.tsx` (580), and the older
`ExecutionEnvironments/catalog/CatalogContent.tsx` (806), which `EEDefinitionsTab`
still mounts. Their four test suites come to 156 KB. That is roughly 2,600 lines
of component and four deletions rather than one, and it is the number a delivery
assessment has to price.

**What the pull request would cost.** The two attempts measure the work: 25
files, +1902/−18 and 51 commits for the version that included the table itself,
14 files, +974/−7 and 5 commits for the narrower blueprint. The smaller one is
the realistic shape — a blueprint in `plugin-catalog-react`, a `columns` input
on the page, a changeset, and a docs page. What it buys is the deletion of this
archetype and of RHDH's fork. Whether that is worth the staff time against the
carrying cost of one `L5` archetype is a priority decision for the people paying
for both, and it is deliberately not decided here: the record records the
trade-off, the decision gets made above it.

Until then, the honest position is that this is a workaround with two filed
asks, no exit yet, and a price attached to earning one. A reviewer should reject
an `L4` record here whose `upstream_issue` is `none`, because a workaround with
no exit is how a gap becomes house style.

One open question belongs to RHDH rather than to us: whether losing the
`filters` input was deliberate — a decision that third-party catalog filters are
not supported in the product — or accidental. If it was accidental it is a bug
report, and it is worth filing either way, because the answer decides whether a
portal can contribute a filter to the stock page at all.

## References

- Backstage frontend system architecture:
  <https://backstage.io/docs/frontend-system/architecture/app>
- Backstage extension blueprints:
  <https://backstage.io/docs/frontend-system/building-plugins/common-extension-blueprints>
- RHDH frontend plugin wiring (legacy reference):
  `docs/dynamic-plugins/frontend-plugin-wiring.md` in `redhat-developer/rhdh`
- RHDH configuration migration to NFS:
  `docs/dynamic-plugins/migrating-config-to-new-frontend-system.md` in
  `redhat-developer/rhdh`
- RHDH plugin migration to NFS:
  `docs/dynamic-plugins/migrating-plugins-to-new-frontend-system.md` in
  `redhat-developer/rhdh`
- The advisory BUI drift check proposed in `#1040`: `bui-baseline.yaml` and
  `scripts/check-bui-drift.mjs`, neither of which is in this repository yet
- Catalog page columns and actions, the open issue this appendix files against:
  <https://github.com/backstage/backstage/issues/33438>
- A page with a loader ignoring attached sub-pages, filed separately:
  <https://github.com/backstage/backstage/issues/36767>
- The two unmerged attempts at columns and actions:
  <https://github.com/backstage/backstage/pull/34350> and
  <https://github.com/backstage/backstage/pull/34397>
- RHDH's catalog page fork:
  <https://github.com/redhat-developer/rhdh/blob/main/packages/app/src/modules/catalog/index.tsx>
- Backstage UI storybook, including the `Recipes/` and `Guidelines/` stories:
  <https://backstage.io/storybook>
