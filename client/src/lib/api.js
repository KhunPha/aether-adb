async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    throw new Error(typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  getDevices: () => request('/api/devices'),
  refreshDevices: () => request('/api/devices/refresh', { method: 'POST' }),
  scanDevices: () => request('/api/devices/scan', { method: 'POST' }),
  restartAdb: () => request('/api/devices/restart-adb', { method: 'POST' }),
  connectDevice: (hostPort) =>
    request('/api/devices/connect', { method: 'POST', body: JSON.stringify({ hostPort }) }),
  disconnectDevice: (hostPort) =>
    request('/api/devices/disconnect', { method: 'POST', body: JSON.stringify({ hostPort }) }),
  pairDevice: (hostPort, pairingCode) =>
    request('/api/devices/pair', { method: 'POST', body: JSON.stringify({ hostPort, pairingCode }) }),

  getScreenshotJson: (serial) =>
    request(`/api/devices/${encodeURIComponent(serial)}/screenshot?format=json`),
  dumpUi: (serial, compressed = false) =>
    request(`/api/devices/${encodeURIComponent(serial)}/ui?compressed=${compressed}`),
  tap: (serial, x, y) =>
    request(`/api/devices/${encodeURIComponent(serial)}/tap`, {
      method: 'POST',
      body: JSON.stringify({ x, y })
    }),
  longPress: (serial, x, y, durationMs = 700) =>
    request(`/api/devices/${encodeURIComponent(serial)}/long-press`, {
      method: 'POST',
      body: JSON.stringify({ x, y, durationMs })
    }),
  swipe: (serial, x1, y1, x2, y2, durationMs = 350) =>
    request(`/api/devices/${encodeURIComponent(serial)}/swipe`, {
      method: 'POST',
      body: JSON.stringify({ x1, y1, x2, y2, durationMs })
    }),
  scroll: (serial, direction, { distancePct = 50, durationMs = 380 } = {}) =>
    request(`/api/devices/${encodeURIComponent(serial)}/scroll`, {
      method: 'POST',
      body: JSON.stringify({ direction, distancePct, durationMs })
    }),
  inputText: (serial, text, pressEnter = false) =>
    request(`/api/devices/${encodeURIComponent(serial)}/text`, {
      method: 'POST',
      body: JSON.stringify({ text, pressEnter })
    }),
  keyevent: (serial, key) =>
    request(`/api/devices/${encodeURIComponent(serial)}/keyevent`, {
      method: 'POST',
      body: JSON.stringify({ key })
    }),
  expandNotifications: (serial) =>
    request(`/api/devices/${encodeURIComponent(serial)}/notifications`, { method: 'POST' }),

  listPackages: (serial, thirdParty = false) =>
    request(`/api/devices/${encodeURIComponent(serial)}/packages?thirdParty=${thirdParty}`),
  launchApp: (serial, payload) =>
    request(`/api/devices/${encodeURIComponent(serial)}/launch-app`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  installFromPlayStore: (serial, packageName) =>
    request(`/api/devices/${encodeURIComponent(serial)}/playstore-install`, {
      method: 'POST',
      body: JSON.stringify({ packageName })
    }),
  openUrl: (serial, url) =>
    request(`/api/devices/${encodeURIComponent(serial)}/open-url`, {
      method: 'POST',
      body: JSON.stringify({ url })
    }),
  forceStop: (serial, packageName) =>
    request(`/api/devices/${encodeURIComponent(serial)}/force-stop`, {
      method: 'POST',
      body: JSON.stringify({ packageName })
    }),
  clearData: (serial, packageName) =>
    request(`/api/devices/${encodeURIComponent(serial)}/clear-data`, {
      method: 'POST',
      body: JSON.stringify({ packageName })
    }),
  shell: (serial, command, asRoot = false) =>
    request(`/api/devices/${encodeURIComponent(serial)}/shell`, {
      method: 'POST',
      body: JSON.stringify({ command, asRoot })
    }),

  getRootStatus: (serial) => request(`/api/devices/${encodeURIComponent(serial)}/root`),
  enableAdbRoot: (serial) =>
    request(`/api/devices/${encodeURIComponent(serial)}/root/enable`, { method: 'POST' }),
  listFiles: (serial, dirPath = '/sdcard', asRoot = false) =>
    request(
      `/api/devices/${encodeURIComponent(serial)}/files?path=${encodeURIComponent(dirPath)}&asRoot=${asRoot}`
    ),
  downloadFileUrl: (serial, remotePath, asRoot = false) =>
    `/api/devices/${encodeURIComponent(serial)}/files/download?path=${encodeURIComponent(
      remotePath
    )}&asRoot=${asRoot}`,
  pushFile: (serial, payload) =>
    request(`/api/devices/${encodeURIComponent(serial)}/files/push`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  deleteFile: (serial, remotePath, asRoot = false) =>
    request(`/api/devices/${encodeURIComponent(serial)}/files/delete`, {
      method: 'POST',
      body: JSON.stringify({ remotePath, asRoot })
    }),
  installApk: (serial, payload) =>
    request(`/api/devices/${encodeURIComponent(serial)}/install-apk`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  setClipboard: (serial, text, paste = false) =>
    request(`/api/devices/${encodeURIComponent(serial)}/clipboard`, {
      method: 'POST',
      body: JSON.stringify({ text, paste })
    }),
  setSystemControl: (serial, control, value) =>
    request(`/api/devices/${encodeURIComponent(serial)}/system`, {
      method: 'POST',
      body: JSON.stringify({ control, value })
    }),
  setPackageEnabled: (serial, packageName, enabled, asRoot = true) =>
    request(`/api/devices/${encodeURIComponent(serial)}/package-state`, {
      method: 'POST',
      body: JSON.stringify({ packageName, enabled, asRoot })
    }),
  getScreenRecordStatus: (serial) =>
    request(`/api/devices/${encodeURIComponent(serial)}/screenrecord`),
  startScreenRecord: (serial, opts = {}) =>
    request(`/api/devices/${encodeURIComponent(serial)}/screenrecord/start`, {
      method: 'POST',
      body: JSON.stringify(opts)
    }),
  stopScreenRecord: (serial) =>
    request(`/api/devices/${encodeURIComponent(serial)}/screenrecord/stop`, { method: 'POST' }),

  getAutoScroll: () => request('/api/autoscroll'),
  startAutoScroll: (payload) =>
    request('/api/autoscroll/start', { method: 'POST', body: JSON.stringify(payload) }),
  stopAutoScroll: (serials = null) =>
    request('/api/autoscroll/stop', { method: 'POST', body: JSON.stringify({ serials }) }),

  fetchStoryLink: (url) =>
    request('/api/story/fetch-link', { method: 'POST', body: JSON.stringify({ url }) }),
  getStoryboards: () => request('/api/storyboards'),
  generateStoryboard: (payload) =>
    request('/api/storyboards/generate', { method: 'POST', body: JSON.stringify(payload) }),
  generateStoryboardFromIdea: (payload) =>
    request('/api/storyboards/from-idea', { method: 'POST', body: JSON.stringify(payload) }),
  importStoryboardFile: (payload) =>
    request('/api/storyboards/import-file', { method: 'POST', body: JSON.stringify(payload) }),
  saveStoryboard: (storyboard) =>
    request('/api/storyboards', { method: 'POST', body: JSON.stringify(storyboard) }),
  deleteStoryboard: (id) =>
    request(`/api/storyboards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  openGoogleFlow: (serial, opts = {}) =>
    request('/api/flow/open', {
      method: 'POST',
      body: JSON.stringify(
        typeof opts === 'string' ? { serial, mode: 'web', url: opts } : { serial, ...opts }
      )
    }),
  writeFlowScene: (payload) =>
    request('/api/flow/write-scene', { method: 'POST', body: JSON.stringify(payload) }),
  getFlowStatus: () => request('/api/flow/status'),
  runFlowStoryboard: (payload) =>
    request('/api/flow/run', { method: 'POST', body: JSON.stringify(payload) }),
  stopFlowRun: () => request('/api/flow/stop', { method: 'POST' }),

  batchAction: (serials, action, payload) =>
    request('/api/batch/action', {
      method: 'POST',
      body: JSON.stringify({ serials, action, payload })
    }),

  mumuLaunch: (vmIndex) => request(`/api/mumu/${encodeURIComponent(vmIndex)}/launch`, { method: 'POST' }),
  mumuShutdown: (vmIndex) => request(`/api/mumu/${encodeURIComponent(vmIndex)}/shutdown`, { method: 'POST' }),
  mumuRestart: (vmIndex) => request(`/api/mumu/${encodeURIComponent(vmIndex)}/restart`, { method: 'POST' }),
  mumuConnect: (vmIndex) => request(`/api/mumu/${encodeURIComponent(vmIndex)}/connect`, { method: 'POST' }),

  getApps: () => request('/api/apps'),
  saveApp: (app) => request('/api/apps', { method: 'POST', body: JSON.stringify(app) }),
  deleteApp: (id) => request(`/api/apps/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getWorkflows: () => request('/api/workflows'),
  saveWorkflow: (workflow) =>
    request('/api/workflows', { method: 'POST', body: JSON.stringify(workflow) }),
  deleteWorkflow: (id) => request(`/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getRuns: () => request('/api/runs'),
  runWorkflow: ({ workflow, workflowId, deviceSerials }) =>
    request('/api/workflows/run', {
      method: 'POST',
      body: JSON.stringify({ workflow, workflowId, deviceSerials })
    }),
  stopRun: (runId) => request(`/api/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' }),
  stopAllRuns: () => request('/api/runs/stop-all', { method: 'POST' }),

  getLogs: () => request('/api/logs'),
  getSettings: () => request('/api/settings'),
  saveSettings: (settings) =>
    request('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),

  getMediaStatus: () => request('/api/media/status'),
  uploadMediaFile: async (file) => {
    const res = await fetch(`/api/media/upload?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Upload failed (${res.status})`);
    return data;
  },
  probeMedia: (filePath) =>
    request('/api/media/probe', { method: 'POST', body: JSON.stringify({ filePath }) }),
  mergeMediaClips: (clipPaths, outputName) =>
    request('/api/media/merge', { method: 'POST', body: JSON.stringify({ clipPaths, outputName }) }),
  makeTikTokShortCut: (payload) =>
    request('/api/media/make-short', { method: 'POST', body: JSON.stringify(payload) }),
  generateSocialMetadata: (payload) =>
    request('/api/publish/generate-metadata', { method: 'POST', body: JSON.stringify(payload) }),
  getPublishJobs: () => request('/api/publish/jobs'),
  runPublishJob: (payload) =>
    request('/api/publish/run', { method: 'POST', body: JSON.stringify(payload) }),
  stopPublishJob: (jobId) =>
    request(`/api/publish/${encodeURIComponent(jobId)}/stop`, { method: 'POST' }),
  stopAllPublishJobs: () => request('/api/publish/stop-all', { method: 'POST' }),
  getDeviceFlowClips: (serial) =>
    request(`/api/flow/device-clips?serial=${encodeURIComponent(serial)}`),
  combineFlowClips: (payload) =>
    request('/api/flow/combine-clips', { method: 'POST', body: JSON.stringify(payload) }),
  buildVideoFromLink: (payload) =>
    request('/api/publish/build-from-link', { method: 'POST', body: JSON.stringify(payload) }),
  renderStoryboardVideo: (payload) =>
    request('/api/media/render-storyboard', { method: 'POST', body: JSON.stringify(payload) }),
  getVideoJob: () => request('/api/media/video-job'),
  stopVideoJob: () => request('/api/media/video-job/stop', { method: 'POST' }),
  mediaStreamUrl: (filePath) => `/api/media/stream?path=${encodeURIComponent(filePath || '')}`,
  mediaDownloadUrl: (filePath) => `/api/media/download?path=${encodeURIComponent(filePath || '')}`,
  getGoogleAiStatus: () => request('/api/google-ai/status'),
  setupGoogleAi: () => request('/api/google-ai/setup', { method: 'POST' }),
  runGoogleAi: (action, serial) =>
    request('/api/google-ai/run', { method: 'POST', body: JSON.stringify({ action, serial }) }),
  stopGoogleAi: () => request('/api/google-ai/stop', { method: 'POST' })
};
