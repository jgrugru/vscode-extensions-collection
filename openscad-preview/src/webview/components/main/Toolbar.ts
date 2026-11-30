import { consume } from "@lit/context";
import { css, html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import {
  ActiveTool,
  ActiveToolContext,
  activeToolContext,
} from "../../contexts/ActiveToolContext";
import type { IconName } from "../atoms/Icon";
import "../atoms/Icon";
import "../atoms/IconButton";

declare global {
  interface HTMLElementTagNameMap {
    "scad-toolbar": Toolbar;
  }
}

interface ToolVariant {
  id: string;
  icon: IconName;
  label: string;
}

interface Tool {
  id: ActiveTool;
  icon: IconName;
  label: string;
  variants?: ToolVariant[];
  defaultVariant?: string;
}

const groups: Tool[][] = [
  [{ id: ActiveTool.Select, icon: "tool-select", label: "Select: click an object to select it" }],
  [
    {
      id: ActiveTool.Measure,
      icon: "tool-measure",
      label: "Measure distances between points",
      defaultVariant: "vertex",
      variants: [
        { id: "vertex", icon: "snap-vertex", label: "Measure: snap to vertices" },
        { id: "edge", icon: "snap-edge", label: "Measure: snap to edges" },
        { id: "face", icon: "snap-face", label: "Measure: snap to faces" },
      ],
    },
  ],
];

@customElement("scad-toolbar")
export class Toolbar extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      position: absolute;
      top: 16px;
      left: 16px;
      gap: 8px;
      align-items: flex-start;
      z-index: 10;
    }

    .group {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: 8px;
      background: var(--vscode-editor-background);
      border: 1px solid var(--vscode-panel-border);
    }

    .group.horizontal {
      flex-direction: row;
    }

    .tool {
      position: relative;
    }

    .variants {
      display: none;
      position: absolute;
      padding-left: 12px;
      left: 100%;
      top: -5px;
    }

    .tool:hover .variants {
      display: flex;
    }
  `;

  @consume({ context: activeToolContext, subscribe: true })
  @state()
  private activeToolContext!: ActiveToolContext;

  private rememberedVariants = new Map<ActiveTool, string>();

  render() {
    return html`
      ${groups.map(
        (group) => html`
          <div class="group">${group.map((tool) => this.renderTool(tool))}</div>
        `,
      )}
    `;
  }

  private renderTool(tool: Tool) {
    const activeVariant = this.getActiveVariant(tool);

    return html`
      <div class="tool">
        <scad-icon-button
          label=${tool.label}
          toggleable
          .checked=${this.activeToolContext?.activeTool === tool.id}
          @change=${() => {
            this.activeToolContext.setActiveTool(tool.id, activeVariant);
            this.requestUpdate();
          }}
        >
          <scad-icon name=${tool.icon}></scad-icon>
        </scad-icon-button>
        ${tool.variants
          ? html`
              <div class="variants">
                <div class="group horizontal">
                  ${tool.variants.map(
                    (variant) => html`
                      <scad-icon-button
                        label=${variant.label}
                        toggleable
                        .checked=${activeVariant === variant.id}
                        @change=${() => {
                          this.rememberedVariants.set(tool.id, variant.id);
                          if (this.activeToolContext.activeTool === tool.id) {
                            this.activeToolContext.setVariant(variant.id);
                          } else {
                            this.activeToolContext.setActiveTool(
                              tool.id,
                              variant.id,
                            );
                          }
                          this.requestUpdate();
                        }}
                      >
                        <scad-icon name=${variant.icon}></scad-icon>
                      </scad-icon-button>
                    `,
                  )}
                </div>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private getActiveVariant(tool: Tool): string | undefined {
    if (!tool.variants) return undefined;
    return this.rememberedVariants.get(tool.id) ?? tool.defaultVariant;
  }
}
