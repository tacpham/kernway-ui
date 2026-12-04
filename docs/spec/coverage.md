# Coverage: five UI kits ↔ kernway-ui

The measure of "complete" in `components.md` 1.0: every component of Ant Design, MUI (core, X, lab),
PrimeReact, SAP UI5 Web Components and Vaadin has a kernway-ui counterpart, or a stated reason. The
lists follow each kit's component index (2026). Where a kit's piece is a plain HTML element or a CSS
property in kernway-ui, the cell says so: that is a counterpart, not a gap.

Status: every row is covered or has a reason. Rows that were gaps when the table was first drawn
(wave W4) name the element added for them.

Shared reasons used below:
- **native**: the platform element styled by the framework's patterns (`ui-button`, `ui-control`,
  links, headings, `<fieldset>`): no element is needed, the tokens style it.
- **css**: a layout or behaviour that one CSS property gives (`position: sticky`, `overflow`, `gap`).
- **app**: a whole screen an app composes from kernway-ui parts (a login form is a `ui-form`).
- **out of scope**: needs a service or a domain the framework does not ship (map tiles, a terminal,
  a captcha provider, spreadsheet formulas); an app can wrap its own as a field (`kernway-ui/dom`).

## Ant Design
| Ant Design | kernway-ui |
|---|---|
| Button, FloatButton, FloatButton.BackTop | native `ui-button`; `ui-speed-dial` (floating button with actions); `ui-back-to-top` |
| Icon | out of scope: apps bring their icon set (SVG); components use text glyphs and accept elements |
| Typography | native headings, paragraphs, `<code>`, with tokens; `ui-truncate` for ellipsis |
| Divider, Flex, Grid, Layout, Space, Splitter | `ui-divider`, `ui-stack`, `ui-grid`, `ui-shell`, `ui-split` |
| Anchor, Breadcrumb, Dropdown, Menu, Pagination, Steps, Tabs | `ui-anchor`, `ui-breadcrumb`, `ui-menu`, `ui-nav-menu`, `ui-pagination`, `ui-steps`, `ui-tabs` |
| Affix | css (`position: sticky`) |
| AutoComplete, Cascader, Checkbox, ColorPicker, DatePicker, Form, Input, InputNumber, Mentions, Radio, Rate, Select, Slider, Switch, TimePicker, Transfer, TreeSelect, Upload | `ui-autocomplete`, `ui-cascader`, `ui-checkbox(-group)`, `ui-color`, `ui-date` (and ranges, periods), `ui-form`, `ui-text` (and kinds), `ui-number`, `ui-mention`, `ui-radio-group`, `ui-rating`, `ui-select`, `ui-slider`, `ui-switch`, `ui-time`, `ui-transfer`, `ui-tree-select`, `ui-file`, `ui-image` |
| Avatar, Avatar.Group | `ui-avatar`, `ui-avatar-group` |
| Badge, Calendar, Card, Carousel, Collapse, Descriptions, Empty, Image, List, Popover, QRCode, Segmented, Statistic, Table, Tag, Timeline, Tooltip, Tour, Tree | `ui-badge`, `ui-calendar` / `ui-scheduler`, `ui-card`, `ui-gallery`, `ui-accordion`, `ui-descriptions`, `ui-empty`, `ui-image-view`, `ui-list`, `ui-popover`, `ui-qrcode`, `ui-segmented`, `ui-stat`, `ui-table`, `ui-tag`, `ui-timeline`, `ui-tooltip`, `ui-tour`, `ui-tree` |
| Alert, Drawer, Message, Modal, Notification, Popconfirm, Progress, Result, Skeleton, Spin, Watermark | `ui-alert` / `ui-banner`, `ui-drawer`, `ui-toast`, `ui-dialog`, `ui-toast`, `ui-confirm`, `ui-progress`, `ui-result`, `ui-skeleton`, `ui-spinner` / `ui-loading-overlay`, `ui-watermark` |
| App, ConfigProvider | theme tokens (`--ui-*`, style packs, density) and `addMessages` / `lang` |

## MUI (core, X, lab)
| MUI | kernway-ui |
|---|---|
| Autocomplete, Button, ButtonGroup, Checkbox, Fab, NumberField, Radio Group, Rating, Select, Slider, Switch, TextField, ToggleButton (Group), Transfer List | `ui-autocomplete`, native `ui-button`, `ui-toolbar` (grouped buttons), `ui-checkbox`, `ui-speed-dial`, `ui-number`, `ui-radio-group`, `ui-rating`, `ui-select`, `ui-slider`, `ui-switch`, `ui-text`, `ui-segmented` (one) / `ui-checkbox-group` (many) or `ui-toolbar` pressed buttons, `ui-transfer` |
| Avatar (Group), Badge, Chip, Divider, Icons, List, Table, Tooltip, Typography | `ui-avatar`, `ui-avatar-group`, `ui-badge`, `ui-tag` / `ui-chips` (removable, in a field), `ui-divider`, out of scope (icons, see Ant), `ui-list`, `ui-table`, `ui-tooltip`, native |
| Alert, Backdrop, Dialog, Progress (linear, circular), Skeleton, Snackbar | `ui-alert`, `ui-loading-overlay` / dialog backdrop, `ui-dialog`, `ui-progress` / `ui-spinner`, `ui-skeleton`, `ui-toast` |
| Accordion, App Bar, Card, Paper, Toolbar | `ui-accordion`, `ui-shell` header, `ui-card`, native surface pattern (`ui-surface`), `ui-toolbar` |
| Bottom Navigation, Breadcrumbs, Drawer (incl. swipeable), Link, Menu, Pagination, Speed Dial, Stepper, Tabs | `ui-bottom-nav` (in `ui-shell`), `ui-breadcrumb`, `ui-drawer` / `ui-shell` drawer, native, `ui-menu`, `ui-pagination`, `ui-speed-dial`, `ui-steps` / `x-ui-steps`, `ui-tabs` |
| Box, Container, Grid, Stack, Image List, Masonry | css / `ui-stack`, `ui-grid`, `ui-gallery` (pictures) / `ui-grid` |
| Modal, Popover, Popper, Portal, Transitions, Click-Away Listener, No SSR, Textarea Autosize, useMediaQuery | `ui-dialog`, `ui-popover`, `popup.ts` placement, top layer (platform popover), motion tokens, platform `popover` light dismiss, not needed (no server rendering), `ui-textarea` (auto-grow), container queries |
| Timeline (lab), Tree View (X), Data Grid (X), Date and Time Pickers (X), Charts (X) | `ui-timeline`, `ui-tree`, `ui-table` / `ui-tree-table`, `ui-date` and family, the `ui-chart-*` family |

## PrimeReact
| PrimeReact | kernway-ui |
|---|---|
| AutoComplete, Calendar, CascadeSelect, Checkbox, Chips, ColorPicker, Dropdown, Editor, FloatLabel, IconField, InputGroup, InputMask, InputNumber, InputOtp, InputSwitch, InputText, InputTextarea, KeyFilter, Knob, ListBox, Mention, MultiSelect, MultiStateCheckbox, Password, RadioButton, Rating, SelectButton, Slider, TreeSelect, TriStateCheckbox, ToggleButton | `ui-autocomplete`, `ui-date` / `ui-calendar`, `ui-cascader`, `ui-checkbox`, `ui-chips`, `ui-color`, `ui-select`, `ui-rich-text`, label above the field by design (a floating label hides the hint and fails zoom), prefix/suffix of `ui-text`, the same, `ui-mask`, `ui-number`, `ui-otp`, `ui-switch`, `ui-text`, `ui-textarea`, `ui-mask` / `pattern`, `ui-slider` (a knob is a slider drawn round; the straight one is easier to use by touch and key), `ui-listbox`, `ui-mention`, `ui-chips` (choices from a list) / `ui-checkbox-group`, `ui-segmented`, `ui-password`, `ui-radio-group`, `ui-rating`, `ui-segmented`, `ui-slider`, `ui-tree-select`, `ui-segmented` (yes / no / not said: a third state needs words, not a mixed box), `ui-toolbar` pressed button |
| Button, SpeedDial, SplitButton | native `ui-button`, `ui-speed-dial`, `ui-toolbar` split button (a button and its `ui-menu`) |
| DataTable, DataView, DataScroller, OrderList, OrgChart, Paginator, PickList, Timeline, Tree, TreeTable, VirtualScroller | `ui-table`, `ui-list` / `ui-grid`, `ui-virtual-list`, `ui-repeater` (reorder) / `ui-transfer`, `ui-org-chart`, `ui-pagination`, `ui-transfer`, `ui-timeline`, `ui-tree`, `ui-tree-table`, `ui-virtual-list` |
| Accordion, Card, DeferredContent, Divider, Fieldset, Panel, ScrollPanel, Splitter, Stepper, TabView, Toolbar | `ui-accordion`, `ui-card`, native `loading="lazy"` / the loader by tag, `ui-divider`, native `<fieldset>` (form groups), `ui-card`, css (`overflow`), `ui-split`, `ui-steps`, `ui-tabs`, `ui-toolbar` |
| ConfirmDialog, ConfirmPopup, Dialog, OverlayPanel, Sidebar, Tooltip | `ui-confirm`, `ui-confirm`, `ui-dialog`, `ui-popover`, `ui-drawer`, `ui-tooltip` |
| FileUpload | `ui-file` |
| Breadcrumb, ContextMenu, Dock, MegaMenu, Menu, Menubar, PanelMenu, Steps, TabMenu, TieredMenu | `ui-breadcrumb`, `ui-menu` (right click), `ui-toolbar` (a dock is a toolbar of app icons), `ui-nav-menu` (groups), `ui-menu`, `ui-toolbar` with menu buttons, `ui-nav-menu`, `ui-steps`, `ui-tabs`, `ui-menu` (submenus) |
| Chart | the `ui-chart-*` family |
| Messages, Message, Toast | `ui-alert`, `ui-alert`, `ui-toast` |
| Carousel, Galleria, Image | `ui-gallery`, `ui-gallery` / `ui-image-view`, `ui-image-view` |
| Avatar, AvatarGroup, Badge, BlockUI, Chip, Inplace, MeterGroup, ProgressBar, ProgressSpinner, ScrollTop, Skeleton, Tag, Terminal | `ui-avatar`, `ui-avatar-group`, `ui-badge`, `ui-loading-overlay`, `ui-tag`, `ui-inplace`, `ui-chart-bar` (one stacked horizontal bar) / `ui-progress`, `ui-progress`, `ui-spinner`, `ui-back-to-top`, `ui-skeleton`, `ui-tag`, out of scope |
| Captcha, Ripple, StyleClass, FocusTrap, Animate On Scroll | out of scope (a provider's script), motion tokens (no ripple: motion is reduced to what tells something), native classes, native `<dialog>` / `inert`, out of scope (decorative motion) |

## SAP UI5 Web Components
| UI5 | kernway-ui |
|---|---|
| Avatar, AvatarGroup, Badge / Tag, BusyIndicator, Button, Card, Carousel, CheckBox, ColorPalette, ColorPicker, ComboBox, DatePicker, DateRangePicker, DateTimePicker, Dialog, ExpandableText, FileUploader, Icon, IllustratedMessage, Input, Label, Link, List, Menu, MessageStrip, MultiComboBox, MultiInput, Panel, Popover, ProgressIndicator, RadioButton, RangeSlider, RatingIndicator, ResponsivePopover, SegmentedButton, Select, Slider, SplitButton, StepInput, Switch, TabContainer, Table, Text, TextArea, TimePicker, Title, Toast, ToggleButton, Token / Tokenizer, Toolbar, Tree | `ui-avatar`, `ui-avatar-group`, `ui-tag`, `ui-spinner`, native `ui-button`, `ui-card`, `ui-gallery`, `ui-checkbox`, `ui-color` palette, `ui-color`, `ui-autocomplete` / `ui-select`, `ui-date`, `ui-date-range`, `ui-datetime`, `ui-dialog`, `ui-truncate`, `ui-file`, out of scope (icons), `ui-empty` / `ui-result`, `ui-text`, native `<label>`, native, `ui-list`, `ui-menu`, `ui-alert`, `ui-chips` (choices from a list) / `ui-checkbox-group`, `ui-chips`, `ui-accordion` / `ui-card`, `ui-popover`, `ui-popover` (a bottom sheet when narrow), `ui-progress`, `ui-radio-group`, `ui-slider` (range), `ui-rating`, `ui-popover`, `ui-segmented`, `ui-select`, `ui-slider`, `ui-toolbar` split button, `ui-number`, `ui-switch`, `ui-tabs`, `ui-table`, native, `ui-textarea`, `ui-time`, native heading, `ui-toast`, `ui-toolbar` pressed button, `ui-chips`, `ui-toolbar`, `ui-tree` |
| Bar, DynamicPage, DynamicSideContent, FlexibleColumnLayout, Form, MediaGallery, NotificationList, Page, ProductSwitch, ShellBar, SideNavigation, Timeline, UploadCollection, UserMenu, ViewSettingsDialog, Wizard, Search, FilterBar, BarcodeScannerDialog, AI prompt pieces | `ui-toolbar`, `ui-page`, `ui-split`, `ui-page` (list and detail side by side), `ui-form`, `ui-gallery`, `ui-list` (an app's notifications, with `ui-badge` count), `ui-page`, `ui-menu` of apps / app, `ui-shell`, `ui-nav-menu`, `ui-timeline`, `ui-file`, `ui-menu` from an avatar, `ui-table` columns / sort / views, `x-ui-steps`, `ui-search` / `ui-command-palette`, `ui-table` filters, `ui-camera`, out of scope (no assistant built in) |

## Vaadin
| Vaadin | kernway-ui |
|---|---|
| Accordion, App Layout, Avatar (Group), Board, Button, Card, Charts, Checkbox, Combo Box, Confirm Dialog, Context Menu, Custom Field, Dashboard, Date Picker, Date Time Picker, Details, Dialog, Email Field, Form Layout, Grid, Grid Pro, Horizontal / Vertical Layout, Icons, Integer / Number / Big Decimal Field, List Box, Markdown, Master-Detail Layout, Menu Bar, Multi-Select Combo Box, Notification, Password Field, Popover, Progress Bar, Radio Button, Rich Text Editor, Scroller, Select, Side Nav, Split Layout, Tabs / Tab Sheet, Text Area, Text Field, Time Picker, Tooltip, Tree Grid, Upload, Virtual List | `ui-accordion`, `ui-shell`, `ui-avatar` / `ui-avatar-group`, `ui-dashboard` / `ui-grid`, native `ui-button`, `ui-card`, the `ui-chart-*` family, `ui-checkbox`, `ui-select` / `ui-autocomplete`, `ui-confirm`, `ui-menu`, `kernway-ui/dom` (`UiFieldElement`), `ui-dashboard`, `ui-date`, `ui-datetime`, `ui-accordion`, `ui-dialog`, `ui-email`, `ui-form` (one to three columns by its width), `ui-table`, `ui-table` in-cell editing, `ui-stack`, out of scope (icons), `ui-number` / `ui-money`, `ui-listbox`, `ui-markdown`, `ui-page`, `ui-toolbar` with menu buttons, `ui-chips` (choices from a list) / `ui-checkbox-group`, `ui-toast`, `ui-password`, `ui-popover`, `ui-progress`, `ui-radio-group`, `ui-rich-text`, css, `ui-select`, `ui-nav-menu`, `ui-split`, `ui-tabs`, `ui-textarea`, `ui-text`, `ui-time`, `ui-tooltip`, `ui-tree-table`, `ui-file`, `ui-virtual-list` |
| CRUD, Login, Cookie Consent, Message Input, Message List, Map, Spreadsheet | `ui-page`, app (a `ui-form` with the contract's 401 handling), app (`ui-banner`), `ui-chat`, `ui-chat`, out of scope (map tiles come from a service), out of scope (formulas; `ui-table` editing, import and XLSX export cover lists of records) |

## Gaps found and filled (wave W4)
| Element | For |
|---|---|
| `ui-toolbar` | Toolbars, button groups, split buttons, menu bars, docks (WAI-ARIA toolbar: one tab stop, arrows inside) |
| `ui-speed-dial` | A floating action button, alone or opening its actions |
| `ui-back-to-top` | A button that appears after scrolling and goes back to the top |
| `ui-avatar-group` | Avatars overlapped, "+3" for the rest |
| `ui-inplace` | Text that turns into its field when activated, saved or cancelled |
| `ui-org-chart` | A hierarchy drawn as boxes and lines (a tree read top-down) |
| `ui-chat` | A message list and a message box |
| `ui-watermark` | A faint repeated text over a region (a screen shown or printed) |
| `ui-bottom-nav` | A bottom navigation bar, shown by `ui-shell` on narrow screens |
