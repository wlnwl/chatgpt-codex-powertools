export function createSettingsPanelController({ doc, win, dom, compressWallpaperFile, onUpdate, onReset, onPreviewSnowDensity, onResetCatPositions, onClearSnowbank }) {
  let settings = {};
  let activeTab = 'appearance';
  const tabs = [
    ['appearance', '外观与毛玻璃'],
    ['wallpaper', '背景壁纸'],
    ['productivity', '大纲与效率'],
    ['woodfish', 'Woodfish 效果'],
  ];
  let fallbackCat = null;
  let dialogEl = null;
  let modalBodyEl = null;
  let statusBadgeEl = null;
  let keyHookAttached = false;
  let fileInputEl = null;
  let wallpaperBusy = false;
  let wallpaperFeedback = '';
  let currentSurface = 'chatgpt';
  let saveModeLabel = '本地同步';

  function controlId(key) {
    return 'ccp-settings-' + key;
  }

  function rowLabel(id, label, detail, labelFor) {
    return dom.el('div', { className: 'ccp-row-label' }, [
      dom.el(labelFor ? 'label' : 'span', {
        className: 'ccp-label-main', id: id + '-label', for: labelFor,
      }, label),
      detail ? dom.el('span', { className: 'ccp-label-sub', id: id + '-detail' }, detail) : null,
    ]);
  }

  function card(title, rows) {
    return dom.el('section', { className: 'ccp-card' }, [
      dom.el('h2', { className: 'ccp-card-title' }, title), ...rows,
    ]);
  }

  function rowSwitch(key, label, detail, checked, onChange) {
    const id = controlId(key);
    const chk = dom.el('input', {
      id,
      type: 'checkbox',
      role: 'switch',
      className: 'ccp-switch',
      'aria-describedby': detail && id + '-detail',
      checked: Boolean(checked),
      onChange: (e) => onChange(Boolean(e.target.checked)),
    });
    return dom.el('div', { className: 'ccp-row' }, [
      rowLabel(id, label, detail, id), chk,
    ]);
  }

  function rowSegmented(key, label, detail, value, options, onChange) {
    const id = controlId(key);
    const seg = dom.el(
      'div',
      {
        className: 'ccp-seg', role: 'group',
        'aria-labelledby': id + '-label',
        'aria-describedby': detail && id + '-detail',
      },
      options.map((opt) =>
        dom.el(
          'button',
          {
            id: id + '-' + opt.value,
            type: 'button',
            className: 'ccp-seg-btn',
            dataset: { active: opt.value === value ? '1' : '0' },
            'aria-pressed': String(opt.value === value),
            onClick: () => {
              if (opt.value !== value) onChange(opt.value);
            },
          },
          opt.label
        )
      )
    );
    return dom.el('div', { className: 'ccp-row' }, [
      rowLabel(id, label, detail), seg,
    ]);
  }

  function rowSlider(key, label, detail, min, max, step, value, formatValue, onChange, onPreview) {
    const id = controlId(key);
    const valEl = dom.el('span', { className: 'ccp-range-value' });
    function syncSlider(input) {
      const current = Number(input.value);
      const formatted = formatValue(current);
      valEl.textContent = formatted;
      input.setAttribute('aria-valuetext', formatted);
      input.style.setProperty('--ccp-range-progress', String((current - min) / (max - min)));
      return current;
    }
    const slider = dom.el('input', {
      id,
      type: 'range',
      className: 'ccp-slider',
      'aria-describedby': detail && id + '-detail',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
      onInput: (e) => {
        const next = syncSlider(e.target);
        onPreview?.(next);
      },
      onChange: (e) => onChange(Number(e.target.value)),
    });
    syncSlider(slider);
    return dom.el('div', { className: 'ccp-row' }, [
      rowLabel(id, label, detail, id),
      dom.el('div', { className: 'ccp-range-group' }, [slider, valEl]),
    ]);
  }

  function renderPetPicker(slot, label, skins) {
    const select = dom.el('select', {
      id: controlId('pet-' + slot),
      className: 'ccp-pet-select',
      onChange: (event) => onUpdate({
        petSkins: { ...resolvePetSkins(settings.petSkins), [slot]: event.target.value },
      }),
    }, Object.entries(PET_OPTIONS).map(([id, name]) => dom.el('option', { value: id }, name)));
    select.value = skins[slot];
    return dom.el('label', { className: 'ccp-row' }, [
      dom.el('span', { className: 'ccp-label-main' }, label), select,
    ]);
  }

  function renderAppearanceTab() {
    const petSkins = resolvePetSkins(settings.petSkins);
    const palette = settings.palette || 'obsidian';
    return [
      card('主题', [
        rowSwitch('enabled', '启用 Prism', '开启本页的外观与效率功能。', settings.enabled, (v) =>
          onUpdate({ enabled: v })
        ),
        !Object.hasOwn(WOODFISH_PALETTES, palette) && rowSegmented(
          'theme',
          '明暗模式',
          null,
          settings.theme || 'auto',
          [
            { value: 'auto', label: '跟随' },
            { value: 'dark', label: '深色' },
            { value: 'light', label: '浅色' },
          ],
          (v) => onUpdate({ theme: v })
        ),
        renderPalettePicker(palette),
        rowSegmented(
          'accent',
          '强调色',
          null,
          settings.accent || 'prism',
          [
            { value: 'prism', label: 'Prism' },
            { value: 'cobalt', label: '钴蓝' },
            { value: 'iris', label: '虹紫' },
            { value: 'amber', label: '琥珀' },
            { value: 'mono', label: '极简' },
          ],
          (v) => onUpdate({ accent: v })
        ),
        rowSlider('glass', '毛玻璃强度', '调节浮层和消息气泡背后的模糊程度。', 0, 1, 0.02, settings.glassStrength ?? 0.78, (n) => `${Math.round(n * 100)}%`, (v) =>
          onUpdate({ glassStrength: v })
        ),
      ]),
      card('雪景与宠物', [
        rowSwitch('winter', '雪夜输入栏', '顶部持续飘雪，运行任务时边框亮起流光。', settings.composerGlow, (v) =>
          onUpdate({ composerGlow: v })
        ),
        rowSlider(
          'snow', '降雪量', '每个聊天累计运行任务 1 小时堆满。设为 0 时停止飘雪并暂停堆积。',
          0, 100, 1, settings.snowDensity ?? 50, (v) => v + '%',
          (v) => onUpdate({ snowDensity: v }), onPreviewSnowDensity
        ),
        dom.el('div', { className: 'ccp-row' }, [
          rowLabel(controlId('snowbank'), '雪面', '雪在雪花的落点附近堆积。输入时只融掉后来堆积的雪。'),
          dom.el('button', { id: controlId('clear-snow'), type: 'button', className: 'ccp-btn', onClick: onClearSnowbank }, '清理积雪'),
        ]),
        dom.el('div', { className: 'ccp-row' }, [
          dom.el('div', { className: 'ccp-row-label' }, [
            dom.el('span', { className: 'ccp-label-main' }, '宠物位置'),
            dom.el('span', { className: 'ccp-label-sub' }, '可拖动叠放，也可用左右方向键移动。'),
          ]),
          dom.el('button', { type: 'button', className: 'ccp-btn', onClick: onResetCatPositions }, '重新排队'),
        ]),
        renderPetPicker('orange', '伙伴一', petSkins),
        renderPetPicker('lilac', '伙伴二', petSkins),
        renderPetPicker('prism', '设置伙伴', petSkins),
        dom.el('div', { className: 'ccp-row' }, [
          dom.el('span', { className: 'ccp-label-sub' }, '像素宠物作者与来源'),
          dom.el('a', {
            className: 'ccp-pet-credit',
            href: 'https://github.com/RMvdesi/obsidian-prism',
            target: '_blank',
            rel: 'noopener noreferrer',
          }, 'RMvdesi / Obsidian Prism'),
        ]),
      ]),
      card('对话显示', [
        rowSlider('chat-width', '对话主栏宽度', null, 50, 96, 2, settings.chatWidthPercent ?? 78, (n) => `${n}%`, (v) =>
          onUpdate({ chatWidthPercent: v })
        ),
        currentSurface === 'codex' && rowSwitch('usage', '会话用量', '在输入栏显示上下文占用和最近一次正文输出速度。', settings.composerUsage !== false, (v) =>
          onUpdate({ composerUsage: v })
        ),
        rowSwitch('cjk-and-ligatures', '中文排版与代码连字', '增加中文行间距并开启代码连字。', settings.fontCjkEnhance, (v) =>
          onUpdate({ fontCjkEnhance: v, codeLigatures: v })
        ),
      ]),
    ];
  }

  function renderPalettePicker(palette) {
    const key = controlId('palette');
    const primary = [['obsidian', '黑曜 Obsidian'], ['warm', '暖石 Warm']];
    const woodfish = Object.entries(WOODFISH_PALETTES).map(([id, value]) =>
      dom.el('option', { value: id }, value.label)
    );
    const select = dom.el('select', {
      id: key, className: 'ccp-pet-select',
      'aria-describedby': key + '-detail',
      onChange: event => onUpdate({ palette: event.target.value }),
    }, [
      ...primary.map(([value, label]) => dom.el('option', { value }, label)),
      dom.el('optgroup', { label: 'Woodfish' }, woodfish),
    ]);
    select.value = palette;
    return dom.el('div', { className: 'ccp-row' }, [
      rowLabel(key, '调色盘', 'Woodfish 配色自带明暗模式。', key), select,
    ]);
  }

  function renderWoodfishTab() {
    const options = settings.woodfish;
    const update = (key, value) => onUpdate({ woodfish: { [key]: value } });
    const toggle = (key, label, detail) =>
      rowSwitch('woodfish-' + key, label, detail, options[key], value => update(key, value));
    return [
      card('Woodfish 效果', [
        toggle('enabled', '启用 Woodfish 效果', '一次开启或关闭本页的界面特效。'),
      ]),
      options.enabled && card('侧栏与浮层', [
        toggle('threadRing', '会话光谱环', '突出当前会话，给后台运行的会话显示柔和边框。'),
        toggle('glass', '菜单与悬浮卡毛玻璃', '启用有底色的磨砂效果。'),
        toggle('smoothCorners', '平滑圆角', '应用于支持的菜单、弹窗和输入面板。'),
      ]),
      options.enabled && card('输入动画', [
        toggle('caret', '渐变光标'),
        toggle('caretTrail', '光标移动拖尾'),
        toggle('typingParticles', '打字粒子'),
        options.typingParticles && rowSlider(
          'woodfish-density', '粒子密度', null, 0, 100, 5, options.particleDensity ?? 45,
          value => value + '%', value => update('particleDensity', value)
        ),
      ]),
      options.enabled && card('回复与代码', [
        toggle('streamReveal', '新字淡入'),
        toggle('streamCaret', '流式回复光标和拖尾'),
        toggle('rainbowText', '回复正文渐变'),
        toggle('codeGradient', '代码语法渐变'),
      ]),
    ];
  }

  async function checkWallpaperVideo(file) {
    const video = doc.createElement('video');
    const url = win.URL.createObjectURL(file);
    try {
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = () => video.videoWidth && video.videoHeight
          ? resolve() : reject(new Error('文件中没有可播放的视频画面。'));
        video.onerror = () => reject(new Error('无法播放这个视频，请选择此设备支持的 MP4 或 WebM 文件。'));
        video.preload = 'metadata';
        video.muted = true;
        video.src = url;
      });
    } finally {
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      win.URL.revokeObjectURL(url);
    }
  }

  async function setWallpaperSource(preset, file) {
    if (wallpaperBusy) return;
    wallpaperBusy = true;
    wallpaperFeedback = file ? '正在读取壁纸…' : '';
    if (dialogEl?.open) renderModalContent();
    try {
      const next = { enabled: Boolean(preset || file), preset, dataUrl: '', videoId: '', name: '' };
      if (file) {
        const isVideo = file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name);
        if (isVideo) {
          if (currentSurface !== 'codex') throw new Error('此页面仅支持图片壁纸。');
          if (!/^(video\/(mp4|webm))$/.test(file.type) && !/\.(mp4|webm)$/i.test(file.name)) {
            throw new Error('请选择 MP4 或 WebM 视频。');
          }
          await checkWallpaperVideo(file);
          try {
            next.videoId = await saveWallpaperVideo(win, file);
          } catch (error) {
            throw new Error(error?.name === 'QuotaExceededError'
              ? '本地存储空间不足，请选择较小的视频。' : '无法保存视频，请检查本地存储空间后重试。');
          }
          next.name = file.name;
        } else {
          if (!file.type.startsWith('image/')) throw new Error('请选择支持的图片或视频文件。');
          Object.assign(next, await compressWallpaperFile(file, doc));
        }
      }
      const previousVideo = settings.wallpaper?.videoId;
      onUpdate({ wallpaper: next });
      wallpaperFeedback = '';
      if (previousVideo && !next.videoId && currentSurface === 'codex') {
        try {
          await removeWallpaperVideo(win);
        } catch {
          wallpaperFeedback = '壁纸已切换，旧视频未能从本地存储中移除。';
        }
      }
    } catch (error) {
      wallpaperFeedback = error?.message || '读取壁纸失败，请重新选择文件。';
    } finally {
      wallpaperBusy = false;
      if (dialogEl?.open) renderModalContent();
    }
  }

  function renderWallpaperTab() {
    const wp = settings.wallpaper || {};
    const videoSupported = currentSurface === 'codex';
    const hasFile = wp.dataUrl || (videoSupported && wp.videoId);
    const key = controlId('wallpaper-preset');
    const presetPicker = dom.el('select', {
      id: key, className: 'ccp-pet-select',
      disabled: wallpaperBusy,
      onChange: event => setWallpaperSource(event.target.value),
    }, [
      dom.el('option', { value: '' }, '本地文件'),
      ...Object.entries(PRISM_WALLPAPER_PRESETS).map(([value, item]) =>
        dom.el('option', { value }, item.label)),
    ]);
    presetPicker.value = wp.preset || '';
    return [
      card('壁纸', [
        rowSwitch('wallpaper-on', '启用背景壁纸', null, wp.enabled, (v) =>
          onUpdate({ wallpaper: { ...wp, enabled: v } })
        ),
        dom.el('div', { className: 'ccp-row' }, [rowLabel(key, '壁纸来源', null, key), presetPicker]),
        dom.el('div', { className: 'ccp-row' }, [
          dom.el('div', { className: 'ccp-row-label' }, [
            dom.el('span', { className: 'ccp-label-main' }, videoSupported ? '图片或视频' : '本地图片'),
            dom.el(
              'span',
              { className: 'ccp-label-sub' },
              hasFile ? (wp.name || '自定义壁纸') : (videoSupported ? '支持图片、MP4 和 WebM 视频。' : '支持 PNG、JPG、WebP。'),
            ),
          ]),
          dom.el('div', { style: { display: 'flex', gap: '8px' } }, [
            dom.el('button', { id: controlId('wallpaper-upload'), type: 'button', className: 'ccp-btn', disabled: wallpaperBusy, onClick: () => fileInputEl?.click?.() }, videoSupported ? '选择文件…' : '选择图片…'),
            hasFile
              ? dom.el(
                  'button',
                  {
                    type: 'button',
                    className: 'ccp-btn',
                    disabled: wallpaperBusy, onClick: () => setWallpaperSource(''),
                  },
                  '清除'
                )
              : null,
          ]),
        ]),
        wallpaperFeedback && dom.el('div', { className: 'ccp-label-sub', role: 'status' }, wallpaperFeedback),
        !wp.preset && rowSegmented(
          'wallpaper-fit', '填充方式', null,
          wp.fit || 'cover',
          [
            { value: 'cover', label: '铺满裁剪' },
            { value: 'contain', label: '完整居中' },
          ],
          (v) => onUpdate({ wallpaper: { ...wp, fit: v } })
        ),
      ]),
      card('显示', [
        rowSwitch('wallpaper-prism-frame', '3D 棱镜画框', '移动鼠标时壁纸呈现轻微视差，画框边缘闪烁星光。', wp.prismFrame !== false, (v) =>
          onUpdate({ wallpaper: { ...wp, prismFrame: v } })
        ),
        rowSlider('wallpaper-opacity', '不透明度', null, 0.05, 0.9, 0.02, wp.opacity ?? 0.26, (n) => `${Math.round(n * 100)}%`, (v) =>
          onUpdate({ wallpaper: { ...wp, opacity: v } })
        ),
        rowSlider('wallpaper-blur', '模糊程度', null, 0, 32, 1, wp.blur ?? 10, (n) => `${n}px`, (v) =>
          onUpdate({ wallpaper: { ...wp, blur: v } })
        ),
        rowSlider('wallpaper-dim', '遮罩强度', '提高壁纸上的文字对比度。', 0, 0.9, 0.02, wp.dim ?? 0.48, (n) => `${Math.round(n * 100)}%`, (v) =>
          onUpdate({ wallpaper: { ...wp, dim: v } })
        ),
        rowSlider('wallpaper-saturation', '背景饱和度', null, 50, 200, 5, wp.saturation ?? 100, (n) => n + '%', (v) =>
          onUpdate({ wallpaper: { ...wp, saturation: v } })
        ),
      ]),
    ];
  }

  function renderProductivityTab() {
    const prompts = Array.isArray(settings.quickPrompts) ? settings.quickPrompts : [];
    const promptRows = prompts.map((item, idx) =>
      dom.el('div', { className: 'ccp-row', style: { alignItems: 'flex-start' } }, [
        dom.el('div', { className: 'ccp-row-label', style: { flex: '1 1 auto' } }, [
          dom.el('span', { className: 'ccp-label-main' }, item.label),
          dom.el('span', { className: 'ccp-label-sub' }, item.text),
        ]),
        dom.el(
          'button',
          {
            type: 'button',
            className: 'ccp-btn',
            onClick: () => {
              const next = prompts.filter((_, i) => i !== idx);
              onUpdate({ quickPrompts: next });
            },
          },
          '删除'
        ),
      ])
    );

    const labelInput = dom.el('input', { id: controlId('prompt-label'), type: 'text', className: 'ccp-outline-search', 'aria-label': '提示词名称', placeholder: '名称', style: { width: '140px' } });
    const textInput = dom.el('input', { id: controlId('prompt-text'), type: 'text', className: 'ccp-outline-search', 'aria-label': '提示词内容', placeholder: '提示词内容' });

    return [
      card('对话与代码', [
        rowSwitch('outline', '对话大纲', '在长对话右侧定位提问、回答章节和文件改动。', settings.outlineEnabled, (v) =>
          onUpdate({ outlineEnabled: v })
        ),
        rowSwitch('code', '代码块与 Diff', '长代码块可折叠，突出 Diff 的增删行。', settings.codeEnhancerEnabled, (v) =>
          onUpdate({ codeEnhancerEnabled: v })
        ),
        rowSlider('code-lines', '代码块折叠阈值', null, 8, 60, 2, settings.codeCollapseLines ?? 18, (n) => `${n} 行`, (v) =>
          onUpdate({ codeCollapseLines: v })
        ),
        rowSwitch(
          'sidebar',
          currentSurface === 'codex' ? '侧边栏紧凑视图' : '侧边栏紧凑视图与会话搜索',
          currentSurface === 'codex' ? '收紧历史条目垂直留白' : '收紧历史条目垂直留白，并添加会话标题筛选',
          settings.sidebarCompactEnabled,
          (v) => onUpdate({ sidebarCompactEnabled: v })
        ),
        currentSurface === 'codex' && rowSwitch('sidebar-filter', '会话快速筛选', '在左侧导轨提供可展开的会话筛选。', settings.sidebarFilterEnabled, (v) =>
          onUpdate({ sidebarFilterEnabled: v })
        ),
        currentSurface === 'codex'
          ? rowSwitch('prompts', '快捷提示词菜单', '输入 /prism 打开常用提示词。', settings.quickPromptPaletteEnabled !== false, (v) =>
              onUpdate({ quickPromptPaletteEnabled: v })
            )
          : rowSwitch('prompts', '快捷提示词', '在输入栏上方显示常用指令。', settings.quickPromptsEnabled, (v) =>
              onUpdate({ quickPromptsEnabled: v })
            ),
        rowSegmented(
          'send-shortcut', '发送快捷键', null,
          settings.sendShortcutMode || 'default',
          [
            { value: 'default', label: '默认 Enter' },
            { value: 'ctrl-enter', label: 'Ctrl+Enter 发送' },
          ],
          (v) => onUpdate({ sendShortcutMode: v })
        ),
      ]),
      card('管理提示词', [
        ...promptRows,
        dom.el('div', { className: 'ccp-prompt-form' }, [
          labelInput,
          textInput,
          dom.el(
            'button',
            {
              type: 'button',
              id: controlId('prompt-add'),
              className: 'ccp-btn ccp-btn-primary',
              onClick: () => {
                const label = labelInput.value.trim();
                const text = textInput.value.trim();
                if (!label || !text) return;
                const next = [...prompts, { id: `custom-${Date.now()}`, label, text }];
                onUpdate({ quickPrompts: next });
              },
            },
            '添加'
          ),
        ]),
      ]),
    ];
  }

  function renderModalContent() {
    if (!modalBodyEl) return;
    const active = doc.activeElement;
    const focusedId = active?.id && modalBodyEl.contains(active) ? active.id : null;
    const scrollTop = modalBodyEl.scrollTop;
    dom.clearNode(modalBodyEl);

    for (const tab of dialogEl.querySelectorAll('.ccp-tab-btn')) {
      const selected = tab.dataset.tab === activeTab;
      tab.hidden = tab.dataset.tab === 'woodfish' && currentSurface !== 'codex';
      tab.dataset.active = selected ? '1' : '0';
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    modalBodyEl.setAttribute('aria-labelledby', controlId('tab-' + activeTab));

    const renderTab = {
      appearance: renderAppearanceTab,
      wallpaper: renderWallpaperTab,
      productivity: renderProductivityTab,
      woodfish: renderWoodfishTab,
    }[activeTab];
    const nodes = renderTab();

    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i]) modalBodyEl.appendChild(nodes[i]);
    }
    if (focusedId) doc.getElementById(focusedId)?.focus?.({ preventScroll: true });
    modalBodyEl.scrollTop = scrollTop;
    if (statusBadgeEl) {
      statusBadgeEl.textContent = currentSurface === 'codex' ? 'Codex 桌面端' : 'ChatGPT 网页端';
    }
  }

  function setModalOpen(open, trigger = doc.activeElement) {
    if (!open) {
      if (dialogEl?.open) dialogEl.close();
      return;
    }
    ensureMounted();
    if (dialogEl.open) return;
    // The pet's drag handler prevents pointer focus. Focus the invoker before
    // showModal so the browser can restore it when the dialog closes.
    if (trigger?.isConnected && trigger !== doc.activeElement) trigger.focus?.({ preventScroll: true });
    renderModalContent();
    dialogEl.showModal();
  }

  function selectTab(tab, focusTab = false) {
    if (activeTab !== tab) {
      activeTab = tab;
      modalBodyEl.scrollTop = 0;
      renderModalContent();
    }
    if (focusTab) doc.getElementById(controlId('tab-' + tab))?.focus?.();
  }

  function onTabsKeyDown(event) {
    const visibleTabs = currentSurface === 'codex' ? tabs : tabs.filter(([key]) => key !== 'woodfish');
    const current = visibleTabs.findIndex(([key]) => key === activeTab);
    const direction = doc.documentElement.dir === 'rtl' ? -1 : 1;
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = current - direction; break;
      case 'ArrowRight': next = current + direction; break;
      case 'Home': next = 0; break;
      case 'End': next = visibleTabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectTab(visibleTabs[(next + visibleTabs.length) % visibleTabs.length][0], true);
  }

  function installBackdropDismiss(element) {
    if ('closedBy' in element) return;
    let outsidePointer = null;
    function isOutside(event) {
      const rect = element.getBoundingClientRect();
      return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    }
    element.addEventListener('pointerdown', event => {
      if (event.button === 0 && isOutside(event)) outsidePointer = event.pointerId;
    });
    element.addEventListener('pointerup', event => {
      if (outsidePointer === event.pointerId) {
        outsidePointer = null;
        if (isOutside(event)) element.close();
      }
    });
    element.addEventListener('pointercancel', () => { outsidePointer = null; });
    element.addEventListener('close', () => { outsidePointer = null; });
  }

  function ensureMounted() {
    if (dialogEl?.isConnected) return;

    if (!fileInputEl) {
      fileInputEl = dom.el('input', {
        type: 'file',
        style: { display: 'none' },
        dataset: { ccpUi: '1' },
        onChange: (event) => {
          const input = event.target;
          const file = input.files?.[0];
          input.value = '';
          if (file) setWallpaperSource('', file);
        },
      });
    }

    statusBadgeEl = dom.el('span', { className: 'ccp-modal-badge' }, currentSurface === 'codex' ? 'Codex 桌面端' : 'ChatGPT 网页端');

    const tabsEl = dom.el('div', {
      className: 'ccp-modal-tabs', role: 'tablist', 'aria-label': '设置分类',
      onKeydown: onTabsKeyDown,
    }, tabs.map(([key, label]) => dom.el('button', {
      id: controlId('tab-' + key), type: 'button', className: 'ccp-tab-btn',
      role: 'tab', 'aria-controls': controlId('panel'), dataset: { tab: key },
      onClick: () => selectTab(key),
    }, label)));

    modalBodyEl = dom.el('div', {
      id: controlId('panel'), className: 'ccp-modal-body', role: 'tabpanel', tabindex: '0',
    });
    const closeButton = dom.el('button', {
      type: 'button', className: 'ccp-btn ccp-modal-close', 'aria-label': '关闭设置', autofocus: true,
      onClick: () => setModalOpen(false),
    }, '✕');

    dialogEl = dom.el(
      'dialog',
      {
        id: 'ccp-settings-dialog',
        className: 'ccp-modal',
        closedby: 'any',
        'aria-labelledby': 'ccp-settings-title',
        dataset: { ccpUi: '1' },
      },
      [
        dom.el('div', { className: 'ccp-modal-head' }, [
          dom.el('div', { className: 'ccp-modal-title-wrap' }, [
            dom.el('span', { className: 'ccp-modal-logo', 'aria-hidden': 'true' }),
            dom.el('h1', { id: 'ccp-settings-title', className: 'ccp-modal-title' }, 'Prism 设置'),
            statusBadgeEl,
          ]),
          closeButton,
        ]),
        tabsEl,
        modalBodyEl,
        fileInputEl,
        dom.el('div', { className: 'ccp-modal-foot' }, [
          dom.el('span', {}, `Alt+P 打开或关闭 · ${saveModeLabel}`),
          dom.el('div', { className: 'ccp-modal-actions' }, [
            dom.el('button', { type: 'button', className: 'ccp-btn', onClick: () => onReset?.() }, '恢复默认'),
            dom.el('button', { type: 'button', className: 'ccp-btn ccp-btn-primary', onClick: () => setModalOpen(false) }, '完成'),
          ]),
        ]),
      ]
    );

    installBackdropDismiss(dialogEl);
    (doc.body || doc.documentElement).appendChild(dialogEl);
  }

  function setComposerTriggerAvailable(available) {
    if (available) {
      fallbackCat?.remove();
      return;
    }
    if (!fallbackCat) {
      fallbackCat = dom.el('button', {
        type: 'button',
        className: 'ccp-winter-cat ccp-prism-fallback',
        dataset: { ccpUi: '1', cat: 'prism' },
        title: '打开 Prism 设置 (Alt+P)',
        'aria-label': '打开 Prism 设置',
        'aria-haspopup': 'dialog',
        'aria-controls': 'ccp-settings-dialog',
        onClick: (event) => setModalOpen(true, event.currentTarget),
      });
    }
    fallbackCat.dataset.pet = resolvePetSkins(settings.petSkins).prism;
    if (!fallbackCat.isConnected) (doc.body || doc.documentElement).appendChild(fallbackCat);
  }

  function onGlobalKeyDown(e) {
    if (!e.isComposing && !e.repeat && e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'p' || e.key === 'P')) {
      e.preventDefault();
      setModalOpen(!dialogEl?.open);
    }
  }

  function apply(nextSettings, surface, modeLabel) {
    settings = nextSettings || {};
    if (surface) currentSurface = surface;
    if (currentSurface !== 'codex' && activeTab === 'woodfish') activeTab = 'appearance';
    if (modeLabel) saveModeLabel = modeLabel;
    ensureMounted();
    fileInputEl.accept = currentSurface === 'codex' ? 'image/*,video/mp4,video/webm,.mp4,.webm' : 'image/*';
    if (!keyHookAttached && win?.addEventListener) {
      win.addEventListener('keydown', onGlobalKeyDown, false);
      keyHookAttached = true;
    }
    if (dialogEl?.open) renderModalContent();
  }

  function destroy() {
    if (keyHookAttached && win?.removeEventListener) {
      win.removeEventListener('keydown', onGlobalKeyDown, false);
      keyHookAttached = false;
    }
    if (dialogEl?.open) dialogEl.close();
    fallbackCat?.remove();
    dialogEl?.remove();
    fallbackCat = null;
    dialogEl = null;
    modalBodyEl = null;
    statusBadgeEl = null;
    fileInputEl = null;
  }

  return { apply, destroy, setModalOpen, setComposerTriggerAvailable };
}
