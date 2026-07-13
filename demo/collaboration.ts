import Vditor from "../src/index"
import "../src/assets/less/index.less"

// 日志工具
function log(msg: string, cssClass?: string) {
    const el = document.getElementById("log-area")
    if (!el) return
    const time = new Date().toLocaleTimeString()
    const cls = cssClass ? ` log-${cssClass}` : ""
    el.innerHTML += `<div class="log-line"><span class="log-time">[${time}]</span><span class="${cls}">${msg}</span></div>`
    el.scrollTop = el.scrollHeight
}

// 更新标记计数
function updateMarksCount() {
    const countEl = document.getElementById("marks-count")
    const statsEl = document.getElementById("marks-stats")
    if (!countEl || !statsEl) return
    const marks = vditor.getCollaboratorMarks()
    countEl.textContent = String(marks.length)
    statsEl.style.display = marks.length > 0 ? "inline-block" : "none"
}

// 初始化编辑器
const vditor = new Vditor("vditor", {
    _lutePath: "src/js/lute/lute.min.js",
    cdn: "",
    mode: "wysiwyg",
    height: 450,
    placeholder: "在此输入内容，然后使用上方面板测试协作标记...",
    toolbar: [
        "emoji", "headings", "bold", "italic", "strike", "link", "|",
        "list", "ordered-list", "check", "outdent", "indent", "|",
        "quote", "line", "code", "inline-code", "|",
        "undo", "redo", "|",
        "edit-mode", "content-theme", "code-theme", "|",
        "fullscreen", "outline", "help",
    ],
    outline: { enable: true, position: "right" },
    debugger: true,
    preview: {
        markdown: { toc: true, mark: true, footnotes: true, autoSpace: true },
        math: { engine: "KaTeX", inlineDigit: true },
    },
    counter: { enable: true, type: "text" },
    hint: { parse: false },

    // 🆕 协作回调配置（可选，也可在 enableCollaboration 之后动态设置）
    collaboration: {
        enable: false,  // 手动开启，不自动
        onMarkAdded: (mark) => {
            const typeLabel = mark.type ? ` [${mark.type}]` : ""
            const ttlLabel = mark.ttl ? ` TTL:${mark.ttl}ms` : ""
            const verLabel = mark.version !== undefined ? ` v${mark.version}` : ""
            log(`📌 onMarkAdded: ${mark.userName} - "${mark.textAnchor.substring(0, 20)}"${typeLabel}${verLabel}${ttlLabel}`)
            updateMarksCount()
        },
        onMarkRemoved: (markId, userId) => {
            log(`🗑 onMarkRemoved: markId=${markId.substring(0, 20)}... userId=${userId}`)
            updateMarksCount()
        },
        onMarksCleared: () => {
            log(`🧹 onMarksCleared: 所有标记已清除`)
            updateMarksCount()
        },
        onMarkShifted: (markId, oldOffset, newOffset) => {
            log(`↔️ onMarkShifted: markId=${markId.substring(0, 20)}... offset ${oldOffset} → ${newOffset}`)
        },
    },
})

// 挂载到 window 方便控制台调用
;(window as any).vditor = vditor
log("✅ Vditor 编辑器初始化完成（含协作回调）")

// ---- 协作面板交互 ----

function updateStatus(enabled: boolean) {
    const badge = document.getElementById("status-badge")
    const enableBtn = document.getElementById("btn-enable")
    const disableBtn = document.getElementById("btn-disable")
    if (!badge || !enableBtn || !disableBtn) return

    if (enabled) {
        badge.textContent = "已开启"
        badge.className = "status enabled"
    } else {
        badge.textContent = "已关闭"
        badge.className = "status disabled"
    }
}

// ---- 基础操作 ----

;(window as any).enableCollab = () => {
    vditor.enableCollaboration()
    log("🔛 协作编辑模式已开启")
    updateStatus(true)
    updateMarksCount()
}

;(window as any).disableCollab = () => {
    vditor.disableCollaboration()
    log("🔒 协作编辑模式已关闭，所有标记已清除")
    updateStatus(false)
    updateMarksCount()
}

;(window as any).addAliceMark = () => {
    const markId = vditor.addCollaboratorMark("user-alice", "Alice")
    if (markId) {
        log(`👩 Alice 添加了标记: <code>${markId}</code>`)
    } else {
        log("⚠️ 请先在编辑器中选中一段文字（或确认协作模式已开启）")
    }
}

;(window as any).addBobMark = () => {
    const markId = vditor.addCollaboratorMark("user-bob", "Bob")
    if (markId) {
        log(`👨 Bob 添加了标记: <code>${markId}</code>`)
    } else {
        log("⚠️ 请先在编辑器中选中一段文字（或确认协作模式已开启）")
    }
}

;(window as any).addCharlieMark = () => {
    const markId = vditor.addCollaboratorMark("user-charlie", "Charlie", "#a142f4")  // 紫色
    if (markId) {
        log(`🧑 Charlie 添加了标记: <code>${markId}</code>`)
    } else {
        log("⚠️ 请先在编辑器中选中一段文字（或确认协作模式已开启）")
    }
}

;(window as any).applySampleMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 6, endOffset: 12, blockIndex: 1 },
        { userId: "user-bob", userName: "Bob", startOffset: 0, endOffset: 15, blockIndex: 2 },
        { userId: "user-charlie", userName: "Charlie", startOffset: 0, endOffset: 8, blockIndex: 3 },
    ])
    log("📋 批量标记已应用：第2段 '协作编辑标记功能的' (Alice)、第3段前半 (Bob)、第4段 'Alice' (Charlie)")
    updateMarksCount()
}

;(window as any).clearAllMarks = () => {
    vditor.clearCollaboratorMarks()
    log("🗑 所有协作标记已清除")
    updateMarksCount()
}

// ---- 🆕 type 字段测试：INSERT / DELETE ----

;(window as any).applyInsertMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 0, endOffset: 10, blockIndex: 1, type: "INSERT" },
        { userId: "user-bob", userName: "Bob", startOffset: 0, endOffset: 8, blockIndex: 2, type: "INSERT" },
        { userId: "user-charlie", userName: "Charlie", startOffset: 5, endOffset: 15, blockIndex: 3, type: "INSERT" },
    ])
    log("✅ 批量 INSERT 标记已应用（绿色下划线）", "insert")
    updateMarksCount()
}

;(window as any).applyDeleteMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 10, endOffset: 20, blockIndex: 1, type: "DELETE" },
        { userId: "user-bob", userName: "Bob", startOffset: 8, endOffset: 16, blockIndex: 2, type: "DELETE" },
        { userId: "user-charlie", userName: "Charlie", startOffset: 0, endOffset: 5, blockIndex: 3, type: "DELETE" },
    ])
    log("❌ 批量 DELETE 标记已应用（红色删除线）", "delete")
    updateMarksCount()
}

;(window as any).applyMixedMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 0, endOffset: 8, blockIndex: 1, type: "INSERT" },
        { userId: "user-bob", userName: "Bob", startOffset: 10, endOffset: 18, blockIndex: 1, type: "DELETE" },
        { userId: "user-charlie", userName: "Charlie", startOffset: 0, endOffset: 10, blockIndex: 2, type: "MODIFY" },
    ])
    log("🔀 混合类型标记已应用：INSERT(绿) + DELETE(红) + MODIFY(蓝)", "highlight")
    updateMarksCount()
}

// ---- 🆕 全局偏移量 / TTL / 版本号 ----

;(window as any).applyGlobalOffsetMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    // 不传 blockIndex，使用全局绝对偏移量自动跨 block 定位
    // 全局偏移量：第2段从 offset 44 开始（约 "协作编辑标记功能的" 位置）
    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 12, endOffset: 18, type: "INSERT" },
        { userId: "user-bob", userName: "Bob", startOffset: 30, endOffset: 40, type: "MODIFY" },
        { userId: "user-charlie", userName: "Charlie", startOffset: 55, endOffset: 65, type: "DELETE" },
    ])
    log("🌐 全局偏移量标记已应用（未传 blockIndex，自动跨 block 定位）", "highlight")
    updateMarksCount()
}

;(window as any).applyTTLMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 0, endOffset: 12, blockIndex: 1, type: "INSERT", ttl: 3000 },
        { userId: "user-bob", userName: "Bob", startOffset: 0, endOffset: 10, blockIndex: 2, type: "DELETE", ttl: 5000 },
        { userId: "user-charlie", userName: "Charlie", startOffset: 0, endOffset: 8, blockIndex: 3, type: "MODIFY", ttl: 3000 },
    ])
    log("⏱ TTL 标记已应用：Alice(3s后消退) Bob(5s后消退) Charlie(3s后消退)", "highlight")
    log("   → 观察：标记会在指定时间后自动消失", "highlight")
    updateMarksCount()
}

;(window as any).applyVersionMarks = () => {
    vditor.enableCollaboration()
    updateStatus(true)

    vditor.applyCollaboratorMarks([
        { userId: "user-alice", userName: "Alice", startOffset: 6, endOffset: 12, blockIndex: 1, type: "INSERT", version: 5 },
        { userId: "user-bob", userName: "Bob", startOffset: 0, endOffset: 15, blockIndex: 2, type: "MODIFY", version: 8 },
        { userId: "user-charlie", userName: "Charlie", startOffset: 0, endOffset: 8, blockIndex: 3, type: "DELETE", version: 12 },
    ])
    log("📌 版本号标记已应用（悬停查看 data-collaborator-version 属性）", "highlight")
    log("   → DOM 元素上已设置 data-collaborator-version 属性", "highlight")
    updateMarksCount()
}

// ---- 🆕 标记管理 ----

;(window as any).showAllMarks = () => {
    const marks = vditor.getCollaboratorMarks()
    if (marks.length === 0) {
        log("📊 当前无协作标记")
        return
    }
    log(`📊 当前共 ${marks.length} 个标记：`, "highlight")
    marks.forEach((m: any, i: number) => {
        const typeLabel = m.type ? ` [${m.type}]` : ""
        const verLabel = m.version !== undefined ? ` v${m.version}` : ""
        const ttlLabel = m.ttl ? ` TTL:${m.ttl}ms` : ""
        log(`  ${i + 1}. ${m.userName} "${m.textAnchor.substring(0, 25)}"${typeLabel}${verLabel}${ttlLabel}`)
    })
    updateMarksCount()
}

;(window as any).removeAliceMarks = () => {
    vditor.removeCollaboratorMarksByUser("user-alice")
    log("🗑 已移除 Alice 的所有标记")
    updateMarksCount()
}

;(window as any).removeBobMarks = () => {
    vditor.removeCollaboratorMarksByUser("user-bob")
    log("🗑 已移除 Bob 的所有标记")
    updateMarksCount()
}

;(window as any).refreshMarks = () => {
    vditor.refreshCollaboratorMarks()
    log("🔄 手动刷新标记完成（已重新定位所有锚点文本）")
    updateMarksCount()
}

log("🎯 协作面板就绪，请选中文字后点击用户按钮测试")
log("🆕 新增功能：INSERT/DELETE类型 | TTL自动过期 | 全局偏移量 | 版本号 | 按用户移除 | 标记列表 | 回调事件")
