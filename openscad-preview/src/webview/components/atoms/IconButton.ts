import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";

declare global {
  interface HTMLElementTagNameMap {
    "scad-icon-button": IconButton;
  }
}

@customElement("scad-icon-button")
export class IconButton extends LitElement {
  static styles = css`
    :host {
      display: inline-flex;
    }

    button {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--vscode-foreground);
      cursor: pointer;
      outline-offset: -1px;
      outline-width: 1px;
    }

    button:hover {
      background: var(--vscode-toolbar-hoverBackground);
    }

    button:focus-visible {
      outline-color: var(--vscode-focusBorder);
      outline-style: solid;
    }

    button.checked {
      background: var(--vscode-inputOption-activeBackground);
      outline: 1px solid var(--vscode-inputOption-activeBorder);
      color: var(--vscode-inputOption-activeForeground);
    }

    ::slotted(svg) {
      display: block;
    }

    .tooltip {
      position: fixed;
      z-index: 1000;
      max-width: 260px;
      padding: 4px 8px;
      border: 1px solid var(--vscode-editorHoverWidget-border);
      border-radius: 4px;
      background: var(--vscode-editorHoverWidget-background);
      color: var(--vscode-editorHoverWidget-foreground);
      font-size: 12px;
      line-height: 1.4;
      white-space: normal;
      pointer-events: none;
    }
  `;

  @property() label = "";
  @property({ type: Boolean, reflect: true }) toggleable = false;
  @property({ type: Boolean, reflect: true }) checked = false;

  @state() private tipStyle: string | null = null;
  private tipTimer?: number;

  render() {
    return html`
      <button
        aria-label=${this.label || nothing}
        role=${this.toggleable ? "switch" : nothing}
        aria-checked=${this.toggleable ? this.checked : nothing}
        class=${this.toggleable && this.checked ? "checked" : ""}
        @click=${this.handleClick}
        @mouseenter=${() => this.showTip(250)}
        @mouseleave=${this.hideTip}
      >
        <slot></slot>
      </button>
      ${this.tipStyle && this.label
        ? html`<span class="tooltip" role="tooltip" style=${this.tipStyle}
            >${this.label}</span
          >`
        : nothing}
    `;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.hideTip();
  }

  // Fixed position from the button's rect so panel overflow can't clip it; anchored to the nearer viewport side.
  private showTip(delay: number, hideAfter?: number) {
    window.clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => {
      const r = this.getBoundingClientRect();
      const x =
        r.left > window.innerWidth / 2
          ? `right:${window.innerWidth - r.right}px`
          : `left:${r.left}px`;
      const y =
        r.bottom + 40 > window.innerHeight
          ? `bottom:${window.innerHeight - r.top + 6}px`
          : `top:${r.bottom + 6}px`;
      this.tipStyle = `${x};${y}`;
      if (hideAfter) {
        this.tipTimer = window.setTimeout(() => this.hideTip(), hideAfter);
      }
    }, delay);
  }

  private hideTip() {
    window.clearTimeout(this.tipTimer);
    this.tipStyle = null;
  }

  private handleClick() {
    if (this.toggleable) {
      this.checked = !this.checked;
    }
    this.showTip(0, 2000);
    this.dispatchEvent(
      new Event("change", { bubbles: true, composed: true }),
    );
  }
}
