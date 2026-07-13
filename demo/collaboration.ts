import Vditor from "../src/index"
import "../src/assets/less/index.less"

// 日志工具
function log(msg: string) {
    const el = document.getElementById("log-area")
    if (!el) return
    const time = new Date().toLocaleTimeString()
    el.innerHTML += `<div class="log-line"><span class="log-time">[${time}]</span>${msg}</div>`
    el.scrollTop = el.scrollHeight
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
})

// 挂载到 window 方便控制台调用
;(window as any).vditor = vditor
log("✅ Vditor 编辑器初始化完成")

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

;(window as any).enableCollab = () => {
    vditor.enableCollaboration()
    log("🔛 协作编辑模式已开启")
    updateStatus(true)
}

;(window as any).disableCollab = () => {
    vditor.disableCollaboration()
    log("🔒 协作编辑模式已关闭，所有标记已清除")
    updateStatus(false)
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
}

;(window as any).clearAllMarks = () => {
    vditor.clearCollaboratorMarks()
    log("🗑 所有协作标记已清除")
}

log("🎯 协作面板就绪，请选中文字后点击用户按钮测试")
