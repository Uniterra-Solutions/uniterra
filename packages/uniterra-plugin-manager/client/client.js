/**
 * Plugin manager, browser half: the **Plugins** entry of the sidebar and the
 * management page it opens, plus the dialog that names a plugin the startup
 * check disabled.
 *
 * The page renders a model the Host owns: it reads `/uniterra/plugin-manager`
 * and posts a disposition to `/uniterra/plugin-manager/disposition`, so the
 * profile is read fresh for every request and this file holds no plugin list of
 * its own. What it renders is what the model says, including the absence: a row
 * whose `controls` is empty draws no control at all, which is how a bundled
 * plugin has neither remove nor switch-off. The strings are this plugin's own
 * dictionary; the model carries data, never copy.
 *
 * The dialog is registered into `shell.overlay`, the frame-wide floating layer,
 * so it reaches the user wherever they are after the start, and it opens only
 * while the model reports an unanswered disablement. Closing it writes nothing:
 * the disablement is already persisted by the check, so the next start asks
 * again; answering "keep" posts the answer and the question is not asked again.
 *
 * React comes from the browser module table (`require('react')`); no other
 * package is imported, and the controls are this file's own markup styled with
 * the host's `--dsw-alias-*` theme tokens.
 */

window.__ModuleLoader__.load({
  id: 'uniterra-plugin-manager',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** The dictionary namespace this page owns. */
    const NS = 'uniterraPluginManager';
    /** The id shared by the sidebar entry and the main panel it opens. */
    const PANEL_ID = 'uniterra-plugins';
    /** The Host route that answers the model. */
    const VIEW_PATH = '/uniterra/plugin-manager';
    /** The Host route that applies one disposition. */
    const DISPOSITION_PATH = '/uniterra/plugin-manager/disposition';
    /** The overlay entry the dialog registers as. */
    const DIALOG_ID = 'uniterra-plugin-manager.disabled';

    const en = {
      panel: 'Plugins',
      pageTitle: 'Installed plugins',
      pageIntro:
        'Everything on this machine, in two classes: what Uniterra brought and what you installed yourself.',
      classBundled: 'Brought by Uniterra',
      classBundledHint:
        'Shipped with Uniterra at the version Uniterra released. There is no remove and no switch-off for these.',
      classUser: 'Installed by you',
      classUserHint: 'You installed these yourself. You can remove them.',
      classEmpty: 'Nothing here.',
      stateEnabled: 'On',
      stateOff: 'Switched off',
      stateDisabled: 'Temporarily disabled',
      disabledBecause: 'Disabled because',
      keepHint: 'Keeping it leaves it disabled until its requirements are met again.',
      remove: 'Remove',
      keep: 'Keep',
      loading: 'Reading the plugin list…',
      loadFailed: 'The plugin list could not be loaded.',
      retry: 'Retry',
      actionFailed: 'The last action failed:',
      dialogTitle: 'These plugins were disabled',
      dialogIntro:
        'Uniterra disabled them because a requirement they declare is not met. Choose what to do with each one. Closing this dialog leaves them disabled, and the question comes back on the next start.',
      dialogClose: 'Close',
    };

    const zh = {
      panel: '插件',
      pageTitle: '已安裝的插件',
      pageIntro: '這台機器上的全部插件，分兩類：Uniterra 帶來的，以及你自己裝的。',
      classBundled: 'Uniterra 帶來',
      classBundledHint: '隨 Uniterra 發佈，版本由 Uniterra 決定。這一類沒有移除，也沒有關閉。',
      classUser: '你自己裝的',
      classUserHint: '這些是你自己裝的，可以移除。',
      classEmpty: '這裡沒有東西。',
      stateEnabled: '啟用中',
      stateOff: '已關閉',
      stateDisabled: '暫時停用',
      disabledBecause: '停用原因',
      keepHint: '選擇保留後，它維持停用，直到依賴再次相容。',
      remove: '移除',
      keep: '保留',
      loading: '正在讀取插件清單…',
      loadFailed: '插件清單載入失敗。',
      retry: '重試',
      actionFailed: '上一次操作失敗：',
      dialogTitle: '以下插件已被停用',
      dialogIntro:
        '它們宣告的依賴未滿足，因此被 Uniterra 停用。請逐個決定如何處置。關掉這個視窗不會改變任何事：它們維持停用，下次啟動會再問一次。',
      dialogClose: '關閉',
    };

    /** Theme tokens the page draws with; a renamed token degrades appearance, never rendering. */
    const TONE = {
      label: 'var(--dsw-alias-label-primary)',
      secondary: 'var(--dsw-alias-label-secondary)',
      tertiary: 'var(--dsw-alias-label-tertiary)',
      border: 'var(--dsw-alias-border-l3)',
      card: 'var(--dsw-alias-bg-layer-2)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      error: 'var(--dsw-alias-state-error-primary)',
    };

    /**
     * Describe a thrown value.
     * @param error - the thrown value.
     * @returns its message.
     */
    function describe(error) {
      return error instanceof Error ? error.message : String(error);
    }

    /**
     * One shared model store: the page and the dialog read the same snapshot,
     * and every action publishes the model the Host answers with.
     * @returns the store.
     */
    function createViewStore() {
      let snapshot = { status: 'loading' };
      const listeners = new Set();
      const publish = (next) => {
        snapshot = next;
        for (const listener of [...listeners]) listener();
      };
      return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        /** Read the model from the Host. */
        async load() {
          try {
            const response = await fetch(VIEW_PATH, {
              headers: { accept: 'application/json' },
              cache: 'no-store',
            });
            if (!response.ok) {
              publish({ status: 'unreadable', detail: `HTTP ${response.status}` });
              return;
            }
            publish(await response.json());
          } catch (error) {
            publish({ status: 'unreadable', detail: describe(error) });
          }
        },
        /**
         * Post one disposition and publish the model it answers with.
         * @param pluginName - the package name.
         * @param disposition - `remove` or `keep`.
         */
        async decide(pluginName, disposition) {
          publish({ ...snapshot, busy: `${pluginName}:${disposition}`, actionError: undefined });
          try {
            const response = await fetch(DISPOSITION_PATH, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ name: pluginName, disposition }),
            });
            const result = await response.json();
            if (result.status === 'ok' && result.view !== undefined) publish(result.view);
            else
              publish({
                ...snapshot,
                busy: undefined,
                actionError: result.detail ?? result.reason ?? `HTTP ${response.status}`,
              });
          } catch (error) {
            publish({ ...snapshot, busy: undefined, actionError: describe(error) });
          }
        },
        /** Drop every subscriber; the owning context calls this on teardown. */
        dispose() {
          listeners.clear();
        },
      };
    }

    /**
     * The dictionary key of one state.
     * @param state - `enabled`, `off` or `disabled`.
     * @returns the key.
     */
    function stateKey(state) {
      if (state === 'enabled') return 'stateEnabled';
      if (state === 'off') return 'stateOff';
      return 'stateDisabled';
    }

    /**
     * The colour of one state.
     * @param state - `enabled`, `off` or `disabled`.
     * @returns the colour.
     */
    function stateColour(state) {
      if (state === 'enabled') return TONE.secondary;
      if (state === 'off') return TONE.tertiary;
      return TONE.warn;
    }

    /**
     * One button; the page's own markup, not the Host's primitives.
     * @param props - the label, the tone, the control name, the disabled flag and the handler.
     * @returns the button element.
     */
    function Action({ label, control, tone, disabled, onClick }) {
      return h(
        'button',
        {
          type: 'button',
          'data-control': control,
          disabled: disabled === true,
          onClick,
          style: {
            font: 'inherit',
            fontSize: 13,
            padding: '4px 12px',
            borderRadius: 6,
            cursor: disabled === true ? 'default' : 'pointer',
            border: `1px solid ${tone === 'danger' ? TONE.error : TONE.border}`,
            background: 'transparent',
            color: tone === 'danger' ? TONE.error : TONE.label,
            opacity: disabled === true ? 0.5 : 1,
          },
        },
        label,
      );
    }

    /**
     * One plugin row. A row with no control draws none.
     * @param props - the translate seat, the row, the busy marker and the disposition handler.
     * @returns the row element.
     */
    function Row({ t, row, busy, onDecide }) {
      const controls = row.controls ?? [];
      const working = busy !== undefined;
      return h(
        'li',
        {
          'data-plugin': row.name,
          'data-class': row.class,
          'data-state': row.state,
          style: {
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 0',
            borderTop: `1px solid ${TONE.border}`,
          },
        },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
          h('span', { style: { color: TONE.label, fontSize: 14, fontWeight: 500 } }, row.name),
          h(
            'span',
            { 'data-version': row.version, style: { color: TONE.tertiary, fontSize: 12 } },
            row.version,
          ),
          h(
            'span',
            {
              'data-state-label': row.state,
              style: { marginLeft: 'auto', fontSize: 12, color: stateColour(row.state) },
            },
            t(stateKey(row.state)),
          ),
        ),
        row.state === 'disabled'
          ? h(
              'p',
              {
                'data-reason': row.reason,
                style: { margin: 0, color: TONE.secondary, fontSize: 12, lineHeight: 1.5 },
              },
              `${t('disabledBecause')} ${row.reason}`,
            )
          : null,
        controls.length === 0
          ? null
          : h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
              controls.map((control) =>
                h(Action, {
                  key: control,
                  control,
                  label: t(control),
                  tone: control === 'remove' ? 'danger' : 'quiet',
                  disabled: working,
                  onClick: () => onDecide(row.name, control),
                }),
              ),
              controls.includes('keep')
                ? h(
                    'span',
                    { 'data-keep-hint': '', style: { color: TONE.tertiary, fontSize: 12 } },
                    t('keepHint'),
                  )
                : null,
            ),
      );
    }

    /**
     * One class of the page.
     * @param props - the translate seat, the class id, its rows, the busy marker and the handler.
     * @returns the section element.
     */
    function Section({ t, id, rows, busy, onDecide }) {
      return h(
        'section',
        { 'data-class': id, style: { marginTop: 28 } },
        h(
          'h2',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              margin: '0 0 4px',
              fontSize: 15,
              color: TONE.label,
            },
          },
          t(id === 'bundled' ? 'classBundled' : 'classUser'),
          h(
            'span',
            {
              'data-count': rows.length,
              style: { color: TONE.tertiary, fontSize: 12, fontWeight: 400 },
            },
            String(rows.length),
          ),
        ),
        h(
          'p',
          { style: { margin: '0 0 8px', color: TONE.secondary, fontSize: 12, lineHeight: 1.5 } },
          t(id === 'bundled' ? 'classBundledHint' : 'classUserHint'),
        ),
        rows.length === 0
          ? h(
              'p',
              { 'data-empty': id, style: { color: TONE.tertiary, fontSize: 12 } },
              t('classEmpty'),
            )
          : h(
              'ul',
              { style: { listStyle: 'none', margin: 0, padding: 0 } },
              rows.map((row) => h(Row, { key: row.name, t, row, busy, onDecide })),
            ),
      );
    }

    /**
     * The page: the two classes, and the load failure when the Host cannot
     * present them.
     * @param props - the translate seat and the shared model store.
     * @returns the page element.
     */
    function Page({ t, view }) {
      const snapshot = React.useSyncExternalStore(
        view.subscribe,
        view.getSnapshot,
        view.getSnapshot,
      );
      React.useEffect(() => {
        void view.load();
      }, []);
      const onDecide = (pluginName, disposition) => {
        void view.decide(pluginName, disposition);
      };
      return h(
        'div',
        {
          'data-uniterra-manager': snapshot.status,
          style: { maxWidth: 880, margin: '0 auto', padding: '24px 32px', color: TONE.label },
        },
        h('h1', { style: { margin: '0 0 4px', fontSize: 18 } }, t('pageTitle')),
        h(
          'p',
          { style: { margin: '0 0 4px', color: TONE.secondary, fontSize: 13, lineHeight: 1.5 } },
          t('pageIntro'),
        ),
        snapshot.status === 'ok'
          ? h(
              'p',
              {
                'data-profile': snapshot.profile,
                style: { margin: 0, color: TONE.tertiary, fontSize: 12 },
              },
              snapshot.profile,
            )
          : null,
        snapshot.status === 'loading'
          ? h('p', { style: { color: TONE.secondary, fontSize: 13 } }, t('loading'))
          : null,
        snapshot.status === 'unreadable'
          ? h(
              'div',
              { 'data-load-failed': '', style: { marginTop: 24 } },
              h(
                'h2',
                { style: { margin: '0 0 6px', fontSize: 15, color: TONE.error } },
                t('loadFailed'),
              ),
              h(
                'p',
                {
                  'data-detail': snapshot.detail,
                  style: {
                    margin: '0 0 12px',
                    color: TONE.secondary,
                    fontSize: 12,
                    lineHeight: 1.5,
                  },
                },
                snapshot.detail,
              ),
              h(Action, {
                control: 'retry',
                label: t('retry'),
                tone: 'quiet',
                disabled: false,
                onClick: () => {
                  void view.load();
                },
              }),
            )
          : null,
        snapshot.actionError !== undefined
          ? h(
              'p',
              {
                'data-action-failed': snapshot.actionError,
                style: { marginTop: 16, color: TONE.error, fontSize: 12, lineHeight: 1.5 },
              },
              `${t('actionFailed')} ${snapshot.actionError}`,
            )
          : null,
        snapshot.status === 'ok'
          ? h(
              'div',
              null,
              snapshot.classes.map((viewClass) =>
                h(Section, {
                  key: viewClass.id,
                  t,
                  id: viewClass.id,
                  rows: viewClass.rows,
                  busy: snapshot.busy,
                  onDecide,
                }),
              ),
            )
          : null,
      );
    }

    /**
     * The dialog: one entry per unanswered disablement, each with the two
     * dispositions, and one close that decides nothing.
     * @param props - the translate seat and the shared model store.
     * @returns the overlay element, or null while nothing is unanswered.
     */
    function DisabledDialog({ t, view }) {
      const snapshot = React.useSyncExternalStore(
        view.subscribe,
        view.getSnapshot,
        view.getSnapshot,
      );
      const [closed, setClosed] = React.useState(false);
      React.useEffect(() => {
        void view.load();
      }, []);
      const dialog = snapshot.status === 'ok' ? snapshot.dialog : null;
      const open = !closed && dialog !== null && dialog.entries.length > 0;
      React.useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setClosed(true);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
          window.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);
      if (!open) return null;
      const working = snapshot.busy !== undefined;
      return h(
        'div',
        {
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            pointerEvents: 'auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0, 0, 0, 0.35)',
          },
        },
        h(
          'div',
          {
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('dialogTitle'),
            'data-dialog': 'disabled',
            style: {
              width: 520,
              maxWidth: '90vw',
              maxHeight: '80vh',
              overflowY: 'auto',
              padding: '20px 24px',
              borderRadius: 12,
              background: TONE.card,
              border: `1px solid ${TONE.border}`,
              color: TONE.label,
              boxShadow: '0 12px 40px rgba(0, 0, 0, 0.28)',
              pointerEvents: 'auto',
            },
          },
          h('h2', { style: { margin: '0 0 6px', fontSize: 16 } }, t('dialogTitle')),
          h(
            'p',
            { style: { margin: '0 0 12px', color: TONE.secondary, fontSize: 12, lineHeight: 1.6 } },
            t('dialogIntro'),
          ),
          h(
            'ul',
            { style: { listStyle: 'none', margin: '0 0 16px', padding: 0 } },
            dialog.entries.map((entry) =>
              h(
                'li',
                {
                  key: entry.name,
                  'data-dialog-entry': entry.name,
                  style: {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: '10px 0',
                    borderTop: `1px solid ${TONE.border}`,
                  },
                },
                h(
                  'div',
                  { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
                  h('span', { style: { fontSize: 14, fontWeight: 500 } }, entry.name),
                  h(
                    'span',
                    {
                      'data-version': entry.version,
                      style: { color: TONE.tertiary, fontSize: 12 },
                    },
                    entry.version,
                  ),
                ),
                h(
                  'p',
                  {
                    'data-reason': entry.reason,
                    style: { margin: 0, color: TONE.secondary, fontSize: 12, lineHeight: 1.5 },
                  },
                  `${t('disabledBecause')} ${entry.reason}`,
                ),
                h(
                  'div',
                  { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  entry.controls.map((control) =>
                    h(Action, {
                      key: control,
                      control: `dialog-${control}`,
                      label: t(control),
                      tone: control === 'remove' ? 'danger' : 'quiet',
                      disabled: working,
                      onClick: () => {
                        void view.decide(entry.name, control);
                      },
                    }),
                  ),
                  entry.controls.includes('keep')
                    ? h(
                        'span',
                        { 'data-keep-hint': '', style: { color: TONE.tertiary, fontSize: 12 } },
                        t('keepHint'),
                      )
                    : null,
                ),
              ),
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', justifyContent: 'flex-end' } },
            h(Action, {
              control: 'close',
              label: t('dialogClose'),
              tone: 'quiet',
              disabled: false,
              onClick: () => setClosed(true),
            }),
          ),
        ),
      );
    }

    /**
     * The sidebar glyph: two stacked plates, one for each class the page keeps
     * apart.
     * @param props - the sidebar's icon share: the requested edge.
     * @returns the icon element.
     */
    function PanelIcon({ size }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          'aria-hidden': true,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('path', { d: 'M4 7.5 12 4l8 3.5-8 3.5z' }),
        h('path', { d: 'M4 12.5 12 16l8-3.5' }),
        h('path', { d: 'M4 17 12 20.5 20 17' }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      /**
       * Register the page, its sidebar entry and the dialog, all owned by this
       * plugin's client context.
       * @param ctx - the browser plugin context.
       */
      apply(ctx) {
        const view = createViewStore();
        ctx.effect(
          () => ctx.locale.register(NS, { en, zh }),
          'uniterra-plugin-manager: dictionaries',
        );
        const t = ctx.locale.bind(NS);
        ctx.effect(
          () => () => {
            view.dispose();
          },
          'uniterra-plugin-manager: model store',
        );
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 2,
              label: () => t('panel'),
              locale: NS,
            },
            PanelIcon,
          ),
        );
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
              inject: () => ({ view }),
            },
            Page,
          ),
        );
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: DIALOG_ID,
              locale: NS,
              inject: () => ({ view }),
            },
            DisabledDialog,
          ),
        );
      },
    };
  },
});
