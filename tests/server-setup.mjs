// The compact sidebar hides the caption and address. The status button
// still carries both, and may initially report the previous port as online.
export async function applyServerPort(page, port) {
  await page.getByLabel("HTTP port").fill(String(port));
  await page.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await page
    .getByTitle("Server online", { exact: true })
    .filter({ has: page.getByText(`127.0.0.1:${port}`, { exact: true }) })
    .waitFor({ state: "attached" });
}
