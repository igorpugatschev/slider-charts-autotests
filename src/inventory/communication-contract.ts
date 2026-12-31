export const expectedOfficeMediatorMessageTypes = [
  "loaded",
  "closingWindow",
  "paste",
  "error",
  "delete",
  "requestSheetFile",
  "requestSheetSelection",
  "requestSheetData",
  "linkChangeResponse",
  "chartStatusResponse",
  "ping",
  "focus",
  "fail",
  "commonStatus.changed",
  "charts.updated",
  "requestFile",
  "openUrl",
  "userInfo",
  "log"
] as const;

export const expectedRpcCommandNames = ["getAll", "updateAll", "checkAll", "update", "editPath"] as const;
