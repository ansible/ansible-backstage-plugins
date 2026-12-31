# UI glossary

**Supporting reference for the [UI decision tree](../bui-ui-decision-tree.md).** This page contains its section 1 definitions and the original A–G hardware-store comparisons.

## How to read this glossary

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

A term is defined once, in section 1 of this glossary. Sections 2 onward of the decision tree use only those terms;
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

## 1. Vocabulary

Groups A to D name constructs. Groups E and F name terms the decision tree uses to
decide, and to keep apart from things that only sound like UI. Group G holds
words still waiting for a definition.

One construct causes more misunderstanding than any other. An **extension
blueprint** is defined below in `A` as a typed factory that produces an
extension: it registers a UI contribution in the extension tree and decides
nothing about how that contribution renders. Everything else in the decision tree
follows from that. "It's just a blueprint" is a claim about the architecture
axis only (`2.1`), and says nothing about the surface axis, where the same
contribution can be stock, composed, overridden or bespoke.

<div id="vocabulary-a"></div>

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

<div id="vocabulary-b"></div>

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

<div id="vocabulary-c"></div>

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

<div id="vocabulary-d"></div>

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

<div id="vocabulary-e"></div>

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

- `Code:` not a construct; the gate the decision tree adds.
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

<div id="plugin-factory-intake"></div>

**Plugin Factory intake** — a human product review, not software or AI. It
handles decisions the tree does not make: whether to take on a new journey and
whether a new plugin fits the Portal. Product management owns the scope
decision. The Portal team reviews plugin proposals at Propose/Review; see
[ADR-016](../../adrs/common/016-plugin-factory-template-vs-plugin.md#decision).

- `Code:` none; no package, no export.
- `In the automation portal:` the review that decides whether converting a
  repository from another tool is something the portal should do, before any
  surface is chosen for it.

<div id="vocabulary-f"></div>

### F. Sounds like UI, isn't

**Software template** — the catalog entity the page lists.

- `Code:` kind `Template`, `v1beta3`.
- `In RHDH (stock):` each card you click on the Software Templates page is a
  template; the page itself is not one.

**Scaffolder action / task** — a step in a template, and a run of one.

- `Code:` a backend action; a task record.
- `In RHDH (stock):` the "Tasks" tab showing the runs you started, which is a
  different tab from Templates.

<div id="vocabulary-g"></div>

### G. Terms awaiting definition

Words that appear in program discussion without an agreed meaning are recorded
here, so that nobody invents a definition for them mid-argument. None may be
used in a decision in the decision tree until it is defined and moved into sections
A to F.

None at present.
