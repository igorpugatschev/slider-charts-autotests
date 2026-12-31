import type { APIRequestContext, Page } from "@playwright/test";
import { getWorkspacePaths } from "../config/paths.js";

export class ChartEditorPage {
  constructor(private readonly page: Page) {}

  get url(): string {
    return getWorkspacePaths().editorBaseUrl;
  }

  async isAvailable(request: APIRequestContext): Promise<boolean> {
    try {
      const response = await request.get(this.url, { timeout: 2_000 });
      return response.ok();
    } catch {
      return false;
    }
  }

  async open(): Promise<void> {
    await this.page.goto(this.url);
  }

  async waitForDocumentReady(): Promise<void> {
    await this.page.waitForLoadState("domcontentloaded");
  }
}
