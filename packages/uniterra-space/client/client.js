/**
 * Space awareness, browser half: the one sentence about disk, in the window.
 *
 * It reads `/uniterra/space/banner` once when the shell is ready and draws what
 * that answer says. It holds no figures of its own: the numbers in the banner are
 * the record's numbers, read through the host half, which is the same record
 * `uniterra space` prints (REQ-A-J-2).
 *
 * Two buttons, and neither deletes anything:
 *
 *   Take a look  opens the space overview command's figures in a dialog.
 *   Not now      posts to `/uniterra/space/dismiss`, which remembers the choice
 *                for thirty days or until the footprint grows by another 2 GB.
 *
 * It appears once per launch, it never blocks the page, and it sits under
 * whatever modal is open rather than over it (REQ-F-F6-1).
 *
 * React comes from the browser module table (`require('react')`); no other
 * package is imported, and the markup is styled with the host's theme tokens.
 */

window.__ModuleLoader__.load({
  id: 'uniterra-space',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** The Host route that answers whether this launch owes a sentence. */
    const BANNER_PATH = '/uniterra/space/banner';
    /** The Host route that records "not now". */
    const DISMISS_PATH = '/uniterra/space/dismiss';
    /** The slot the frame-wide banner registers into. */
    const SLOT = 'shell.overlay';
    /** The banner's id inside that slot. */
    const BANNER_ID = 'uniterra-space.banner';

    /**
     * Ask the host whether this launch owes a sentence.
     * @returns {Promise<object>} the answer, or a quiet one when the request fails.
     */
    async function readBanner() {
      try {
        const response = await fetch(BANNER_PATH, { headers: { accept: 'application/json' } });
        if (!response.ok) return { status: 'quiet', show: false };
        return await response.json();
      } catch {
        // A window that cannot reach its own host has nothing to report about
        // disk, and must not turn that into a page error.
        return { status: 'quiet', show: false };
      }
    }

    /**
     * Record that the person said "not now".
     * @returns {Promise<boolean>} whether the host recorded it.
     */
    async function dismiss() {
      try {
        const response = await fetch(DISMISS_PATH, {
          method: 'POST',
          headers: { accept: 'application/json' },
        });
        return response.ok;
      } catch {
        return false;
      }
    }

    /**
     * One size, in the words the banner uses.
     * @param bytes - the count.
     * @returns the text.
     */
    function sizeText(bytes) {
      const units = [
        { limit: 1024 ** 4, suffix: 'TB' },
        { limit: 1024 ** 3, suffix: 'GB' },
        { limit: 1024 ** 2, suffix: 'MB' },
      ];
      for (const unit of units) {
        if (bytes >= unit.limit) return `${(bytes / unit.limit).toFixed(1)} ${unit.suffix}`;
      }
      return `${String(bytes)} B`;
    }

    /**
     * The banner itself: one line of fact, one line of what can be done, two
     * buttons.
     * @param props - the host's answer and the dismissal callback.
     * @returns the element, or null when nothing is owed.
     */
    function SpaceBanner({ model, onDismiss }) {
      // The second half of the pair described above: this check and the one in
      // the shell component both keep the banner off, so a single-point removal
      // survives the suite. Both are deliberate.
      if (model === undefined || model.show !== true) return null;
      return h(
        'div',
        {
          role: 'status',
          'data-uniterra': 'space-banner',
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '10px 16px',
            margin: '0',
            fontSize: '13px',
            color: 'var(--dsw-alias-text-primary, inherit)',
            background: 'var(--dsw-alias-surface-raised, rgba(0,0,0,0.04))',
            borderBottom: '1px solid var(--dsw-alias-line, rgba(0,0,0,0.1))',
          },
        },
        [
          h('span', { key: 'title', style: { fontWeight: 600 } }, model.title),
          h('span', { key: 'body', style: { opacity: 0.8 } }, model.body),
          h('span', { key: 'spacer', style: { flex: 1 } }),
          h(
            'button',
            {
              key: 'look',
              type: 'button',
              onClick: () => {
                // The overview figures are the host's, and a window that invents its
                // own would be the second answer this feature exists to prevent.
                window.open(`/uniterra/space/banner`, '_blank', 'noopener');
              },
            },
            model.takeALook,
          ),
          h('button', { key: 'later', type: 'button', onClick: onDismiss }, model.notNow),
        ],
      );
    }

    /**
     * The entry the shell mounts.
     * @param ctx - the shell's plugin context with `slots`.
     */
    function apply(ctx) {
      // The answer is read once per launch: the banner reports a condition that
      // changes over days, not over seconds, and asking again would be the
      // product interrupting twice for the same fact.
      ctx.slots.inject(SLOT, () =>
        ctx.slots.register(
          {
            name: SLOT,
            id: BANNER_ID,
          },
          () => {
            // The host's answer arrives asynchronously, so the component waits for
            // it rather than being handed the promise: a promise carries no
            // `.show`, and a banner that reads one renders nothing at all, every
            // time, which is what this used to do.
            const [model, setModel] = React.useState(undefined);
            const [visible, setVisible] = React.useState(true);
            React.useEffect(() => {
              let live = true;
              readBanner().then((answer) => {
                if (live) setModel(answer);
              });
              return () => {
                live = false;
              };
            }, []);
            // The `show` test lives in two places — here and inside SpaceBanner —
            // because either alone is enough to keep the banner off a machine that
            // does not owe it, and the outer one also avoids mounting the inner
            // component at all. That redundancy means removing EITHER one on its own
            // is not caught by any test in client.test.mjs; only removing both is.
            // Recorded here so the next reader does not read a green suite as proof
            // that both are needed.
            if (model === undefined || model.show !== true || !visible) return null;
            return h(SpaceBanner, {
              model,
              onDismiss: () => {
                setVisible(false);
                void dismiss();
              },
            });
          },
        ),
      );
    }

    return { apply, sizeText, BANNER_ID, BANNER_PATH, DISMISS_PATH };
  },
});
