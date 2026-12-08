export function getDefaultApps() {
  return [
    {
      id: 'facebook',
      name: 'Facebook',
      packageCandidates: ['com.facebook.katana', 'com.facebook.lite'],
      urlFallback: '',
      category: 'Social',
      accent: '#1877F2',
      shortLabel: 'FB',
      pinned: true
    },
    {
      id: 'youtube',
      name: 'YouTube',
      packageCandidates: ['com.google.android.youtube', 'com.google.android.apps.youtube.mango'],
      urlFallback: '',
      category: 'Video',
      accent: '#FF0033',
      shortLabel: 'YT',
      pinned: true
    },
    {
      id: 'tiktok',
      name: 'TikTok',
      packageCandidates: ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'],
      urlFallback: '',
      category: 'Video',
      accent: '#FE2C55',
      shortLabel: 'TT',
      pinned: true
    },
    {
      id: 'instagram',
      name: 'Instagram',
      packageCandidates: ['com.instagram.android'],
      urlFallback: '',
      category: 'Social',
      accent: '#E1306C',
      shortLabel: 'IG',
      pinned: true
    },
    {
      id: 'messenger',
      name: 'Messenger',
      packageCandidates: ['com.facebook.orca', 'com.facebook.mlite'],
      urlFallback: '',
      category: 'Messaging',
      accent: '#0084FF',
      shortLabel: 'MSG',
      pinned: true
    },
    {
      id: 'telegram',
      name: 'Telegram',
      packageCandidates: ['org.telegram.messenger', 'org.telegram.messenger.web'],
      urlFallback: '',
      category: 'Messaging',
      accent: '#26A5E4',
      shortLabel: 'TG',
      pinned: true
    },
    {
      id: 'chrome',
      name: 'Chrome',
      packageCandidates: ['com.android.chrome', 'org.chromium.webview_shell'],
      urlFallback: '',
      category: 'Browser',
      accent: '#4285F4',
      shortLabel: 'CHR',
      pinned: true
    },
    {
      id: 'x-twitter',
      name: 'X (Twitter)',
      packageCandidates: ['com.twitter.android'],
      urlFallback: '',
      category: 'Social',
      accent: '#94A3B8',
      shortLabel: 'X',
      pinned: false
    },
    {
      id: 'play-store',
      name: 'Play Store',
      packageCandidates: ['com.android.vending'],
      urlFallback: '',
      category: 'System',
      accent: '#00C853',
      shortLabel: 'PLAY',
      pinned: false
    },
    {
      id: 'google-flow',
      name: 'Google Flow',
      packageCandidates: ['com.google.android.apps.labs.whisk'],
      urlFallback: '',
      category: 'AI Video',
      accent: '#8B5CF6',
      shortLabel: 'FLOW',
      pinned: true
    },
    {
      id: 'settings',
      name: 'Settings',
      packageCandidates: ['com.android.settings'],
      urlFallback: '',
      category: 'System',
      accent: '#64748B',
      shortLabel: 'SET',
      pinned: true
    }
  ];
}

export function getDefaultWorkflows() {
  const now = new Date().toISOString();
  return [
    {
      id: 'wf-youtube-browse',
      name: 'YouTube: Open & Browse Feed',
      description: 'Launches YouTube, waits for feed to load, and scrolls smoothly through videos.',
      repeatCount: 1,
      staggerMs: 300,
      updatedAt: now,
      steps: [
        {
          id: 'step-1',
          type: 'open_app',
          label: 'Open YouTube',
          packageName: 'com.google.android.youtube',
          autoInstallPlayStore: true
        },
        {
          id: 'step-2',
          type: 'wait',
          label: 'Wait for home feed',
          minMs: 2500,
          maxMs: 3500
        },
        {
          id: 'step-3',
          type: 'scroll',
          label: 'Scroll feed down (3x)',
          direction: 'down',
          distancePct: 55,
          durationMs: 420,
          repeat: 3,
          delayBetweenMs: 1200
        }
      ]
    },
    {
      id: 'wf-facebook-browse',
      name: 'Facebook: Open & Scroll Feed',
      description: 'Opens Facebook (or Facebook Lite), waits, and scrolls down the news feed.',
      repeatCount: 1,
      staggerMs: 300,
      updatedAt: now,
      steps: [
        {
          id: 'step-fb-1',
          type: 'open_app',
          label: 'Open Facebook',
          packageName: 'com.facebook.katana',
          fallbackPackages: ['com.facebook.lite'],
          autoInstallPlayStore: true
        },
        {
          id: 'step-fb-2',
          type: 'wait',
          label: 'Wait for feed',
          minMs: 2500,
          maxMs: 3500
        },
        {
          id: 'step-fb-3',
          type: 'scroll',
          label: 'Scroll feed down (4x)',
          direction: 'down',
          distancePct: 55,
          durationMs: 450,
          repeat: 4,
          delayBetweenMs: 1400
        }
      ]
    },
    {
      id: 'wf-yt-search-template',
      name: 'YouTube: Search & Open First Result',
      description: 'Template showing UI element selection: taps YouTube Search icon, types query, and submits.',
      repeatCount: 1,
      staggerMs: 400,
      updatedAt: now,
      steps: [
        {
          id: 'step-yts-1',
          type: 'open_app',
          label: 'Open YouTube',
          packageName: 'com.google.android.youtube'
        },
        {
          id: 'step-yts-2',
          type: 'wait',
          label: 'Wait for app ready',
          minMs: 2000,
          maxMs: 2500
        },
        {
          id: 'step-yts-3',
          type: 'tap_element',
          label: 'Tap Search button',
          selector: {
            descContains: 'Search',
            clickableOnly: true
          },
          timeoutMs: 6000
        },
        {
          id: 'step-yts-4',
          type: 'input_text',
          label: 'Type search query',
          text: 'lofi hip hop',
          pressEnter: true
        },
        {
          id: 'step-yts-5',
          type: 'wait',
          label: 'Wait for results',
          minMs: 2000,
          maxMs: 2500
        },
        {
          id: 'step-yts-6',
          type: 'scroll',
          label: 'Scroll results',
          direction: 'down',
          distancePct: 45,
          durationMs: 400,
          repeat: 2,
          delayBetweenMs: 1000
        }
      ]
    }
  ];
}

export function getDefaultSettings() {
  return {
    adbPath: '',
    mumuManagerPath: '',
    defaultFps: 10,
    autoRefreshAfterAction: true,
    autoConnectMuMu: true,
    autoConnectEmulators: true,
    defaultScrollDistancePct: 50,
    defaultScrollDurationMs: 380,
    autoInstallPlayStore: true,
    allowBrowserFallback: false,
    googleFlowUrl: 'https://flow.google',
    geminiApiKey: ''
  };
}
