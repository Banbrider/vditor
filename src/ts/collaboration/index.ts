/**
 * 协作编辑标记模块
 * 用于高亮显示其他协作者编辑的内容，悬停可查看编辑者用户名
 */
class Collaboration {
    public enabled: boolean = false;
    private vditor: IVditor;
    /** 存储所有标记数据（用于刷新恢复） */
    private markStore: ICollaboratorMarkStore[] = [];
    private userColorMap: Map<string, string> = new Map();
    /** 保存原始 input 回调，用于 disable 时恢复 */
    private originalInputCallback: ((value: string) => void) | undefined;
    /** 事件回调 */
    private callbacks: ICollaborationCallbacks = {};
    /** TTL 定时器映射（markId -> timeoutId） */
    private ttlTimers: Map<string, number> = new Map();

    static readonly USER_COLORS = [
        "#4285f4", "#34a853", "#fbbc04", "#ea4335", "#a142f4", "#00bcd4"
    ];

    static getUserColor(userId: string): string {
        let hash = 0;
        for (let i = 0; i < userId.length; i++) {
            hash = ((hash << 5) - hash) + userId.charCodeAt(i);
            hash |= 0;
        }
        return Collaboration.USER_COLORS[Math.abs(hash) % Collaboration.USER_COLORS.length];
    }

    constructor(vditor: IVditor) {
        this.vditor = vditor;
    }

    /**
     * 设置事件回调
     */
    setCallbacks(callbacks: ICollaborationCallbacks): void {
        this.callbacks = callbacks;
    }

    /**
     * 安装刷新钩子：每次编辑器 input 后重新渲染所有标记
     */
    installRefreshHook(): void {
        if (this.originalInputCallback !== undefined) {
            return; // 已安装
        }
        this.originalInputCallback = this.vditor.options.input;
        const self = this;
        this.vditor.options.input = function (value: string) {
            self.refreshMarks();
            if (self.originalInputCallback) {
                self.originalInputCallback(value);
            }
        };
    }

    /**
     * 卸载刷新钩子
     */
    uninstallRefreshHook(): void {
        if (this.originalInputCallback !== undefined) {
            this.vditor.options.input = this.originalInputCallback;
            this.originalInputCallback = undefined;
        }
    }

    /**
     * 对选区添加协作者标记。
     * 自动处理跨 block 多行选区：逐个文本节点包裹。
     */
    addMark(range: Range, userId: string, userName: string,
        color?: string, options?: {
            type?: TCollaboratorMarkType;
            version?: number;
            ttl?: number;
            className?: string;
            style?: Partial<CSSStyleDeclaration>;
        }): string | null {
        const userColor = color || Collaboration.getUserColor(userId);

        if (!this.userColorMap.has(userId)) {
            this.userColorMap.set(userId, userColor);
        }

        const markId = "collab-" + Date.now() + "-" + Math.random().toString(36).substr(2, 9);

        // 先获取选中文本作为锚点
        const selectedText = range.toString();
        if (!selectedText.trim()) {
            return null;
        }

        const opts = options || {};

        // 将标记数据存入 store
        const storeEntry: ICollaboratorMarkStore = {
            markId,
            userId,
            userName,
            color: userColor,
            textAnchor: selectedText,
            type: opts.type,
            version: opts.version,
            ttl: opts.ttl,
            className: opts.className,
            style: opts.style,
        };
        this.markStore.push(storeEntry);

        // 立即在 DOM 中渲染标记（逐个文本节点包裹，避免跨 block 问题）
        this.wrapTextNodesInRange(range, userId, userName, markId, userColor, storeEntry);

        // 设置 TTL 自动过期
        if (opts.ttl && opts.ttl > 0) {
            this.scheduleTTL(markId, opts.ttl);
        }

        // 触发回调
        if (this.callbacks.onMarkAdded) {
            this.callbacks.onMarkAdded({ ...storeEntry });
        }

        return markId;
    }

    /**
     * 按位置偏移量批量应用协作标记
     */
    applyMarks(marksData: ICollaboratorMarkData[]): void {
        if (!this.vditor.wysiwyg) { return; }

        marksData.forEach((data) => {
            const userColor = data.color || Collaboration.getUserColor(data.userId);
            if (!this.userColorMap.has(data.userId)) {
                this.userColorMap.set(data.userId, userColor);
            }

            const markId = data.markId
                || ("collab-" + Date.now() + "-" + Math.random().toString(36).substr(2, 9));

            // 按 offset 定位文本并包裹
            this.wrapByOffset(
                data.blockIndex, data.startOffset, data.endOffset,
                data.userId, data.userName, markId, userColor, data
            );

            // 存入 store
            const textAnchor = this.getTextByOffset(data.blockIndex, data.startOffset, data.endOffset);
            if (textAnchor) {
                const storeEntry: ICollaboratorMarkStore = {
                    markId,
                    userId: data.userId,
                    userName: data.userName,
                    color: userColor,
                    textAnchor,
                    type: data.type,
                    version: data.version,
                    ttl: data.ttl,
                    className: data.className,
                    style: data.style,
                    startOffset: data.startOffset,
                    blockIndex: data.blockIndex,
                };
                this.markStore.push(storeEntry);

                // 设置 TTL 自动过期
                if (data.ttl && data.ttl > 0) {
                    this.scheduleTTL(markId, data.ttl);
                }

                // 触发回调
                if (this.callbacks.onMarkAdded) {
                    this.callbacks.onMarkAdded({ ...storeEntry });
                }
            }
        });
    }

    /**
     * 刷新所有标记：先清除所有 span，再根据 textAnchor 重新查找并包裹
     */
    refreshMarks(): void {
        if (!this.enabled || !this.vditor.wysiwyg) { return; }
        if (this.markStore.length === 0) { return; }

        // 记录刷新前标记的偏移量（用于漂移检测）
        const offsetBefore = this.collectMarkOffsets();

        // 移除所有现有标记 span（解包保留文本）
        this.unwrapAllSpans();

        // 遍历存储的标记，在 DOM 中查找锚点文本并重新包裹
        const editor = this.vditor.wysiwyg.element;
        const validMarks: ICollaboratorMarkStore[] = [];

        this.markStore.forEach((mark) => {
            const found = this.findAndWrapText(editor, mark);
            if (found) {
                validMarks.push(mark);
            }
        });

        // 清除已失效的标记（锚点文本被删除的）
        const removedMarks = this.markStore.filter(
            (m) => !validMarks.some((v) => v.markId === m.markId)
        );
        this.markStore = validMarks;

        // 清理被移除标记的 TTL 定时器
        removedMarks.forEach((m) => this.clearTTL(m.markId));

        // 检测漂移并触发回调
        if (this.callbacks.onMarkShifted) {
            const offsetAfter = this.collectMarkOffsets();
            validMarks.forEach((mark) => {
                const oldOffset = offsetBefore.get(mark.markId);
                const newOffset = offsetAfter.get(mark.markId);
                if (oldOffset !== undefined && newOffset !== undefined && oldOffset !== newOffset) {
                    this.callbacks.onMarkShifted!(mark.markId, oldOffset, newOffset);
                }
            });
        }
    }

    /**
     * 移除单个标记
     */
    removeMark(markId: string): void {
        const mark = this.markStore.find((m) => m.markId === markId);
        // 从 DOM 中移除
        if (this.vditor.wysiwyg) {
            this.vditor.wysiwyg.element.querySelectorAll(
                `[data-collaborator-id="${markId}"]`
            ).forEach((el: HTMLElement) => {
                el.outerHTML = el.innerHTML;
            });
        }
        // 从 store 中移除
        this.markStore = this.markStore.filter((m) => m.markId !== markId);
        // 清理 TTL 定时器
        this.clearTTL(markId);
        // 触发回调
        if (mark && this.callbacks.onMarkRemoved) {
            this.callbacks.onMarkRemoved(markId, mark.userId);
        }
    }

    /**
     * 按用户批量移除标记
     */
    removeMarksByUser(userId: string): void {
        const userMarks = this.markStore.filter((m) => m.userId === userId);
        if (userMarks.length === 0) { return; }

        // 从 DOM 中移除该用户的所有标记
        if (this.vditor.wysiwyg) {
            this.vditor.wysiwyg.element.querySelectorAll(
                `[data-collaborator-user="${userId}"]`
            ).forEach((el: HTMLElement) => {
                el.outerHTML = el.innerHTML;
            });
        }

        // 从 store 中移除并清理 TTL
        userMarks.forEach((mark) => {
            this.clearTTL(mark.markId);
            if (this.callbacks.onMarkRemoved) {
                this.callbacks.onMarkRemoved(mark.markId, mark.userId);
            }
        });

        this.markStore = this.markStore.filter((m) => m.userId !== userId);
    }

    /**
     * 清除所有标记（DOM + store）
     */
    clearMarks(): void {
        if (this.vditor.wysiwyg) {
            this.unwrapAllSpans();
        }
        this.markStore = [];
        // 清理所有 TTL 定时器
        this.ttlTimers.forEach((timerId) => clearTimeout(timerId));
        this.ttlTimers.clear();
        // 触发回调
        if (this.callbacks.onMarksCleared) {
            this.callbacks.onMarksCleared();
        }
    }

    /**
     * 获取所有标记的只读快照
     */
    getMarks(): ICollaboratorMarkStore[] {
        return this.markStore.map((m) => ({ ...m }));
    }

    // ========== 内部方法 ==========

    /**
     * 设置 TTL 自动过期定时器
     */
    private scheduleTTL(markId: string, ttl: number): void {
        // 清除已有定时器（防止重复）
        this.clearTTL(markId);
        const timerId = window.setTimeout(() => {
            this.removeMark(markId);
        }, ttl);
        this.ttlTimers.set(markId, timerId);
    }

    /**
     * 清除指定标记的 TTL 定时器
     */
    private clearTTL(markId: string): void {
        const timerId = this.ttlTimers.get(markId);
        if (timerId !== undefined) {
            clearTimeout(timerId);
            this.ttlTimers.delete(markId);
        }
    }

    /**
     * 收集所有标记当前的全局偏移量（用于漂移检测）
     */
    private collectMarkOffsets(): Map<string, number> {
        const offsets = new Map<string, number>();
        if (!this.vditor.wysiwyg) { return offsets; }

        this.markStore.forEach((mark) => {
            const span = this.vditor.wysiwyg.element.querySelector(
                `[data-collaborator-id="${mark.markId}"]`
            );
            if (span) {
                const offset = this.getNodeGlobalOffset(span);
                if (offset >= 0) {
                    offsets.set(mark.markId, offset);
                }
            }
        });
        return offsets;
    }

    /**
     * 获取某节点在整个编辑器中的全局字符偏移量
     */
    private getNodeGlobalOffset(node: Node): number {
        const blocks = this.vditor.wysiwyg.element.querySelectorAll('[data-block="0"]');
        let globalOffset = 0;

        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i];
            if (block.contains(node)) {
                // 在该 block 内计算偏移
                const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
                let blockOffset = 0;
                while (walker.nextNode()) {
                    const textNode = walker.currentNode as Text;
                    if (textNode === node || textNode.parentElement === node) {
                        return globalOffset + blockOffset;
                    }
                    blockOffset += textNode.textContent.length;
                }
                return globalOffset + blockOffset;
            }
            // 累加该 block 的全部文本长度
            const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                globalOffset += walker.currentNode.textContent.length;
            }
        }
        return -1;
    }

    /**
     * 遍历 range 中的文本节点并逐个包裹（解决跨 block 多行选区问题）
     */
    private wrapTextNodesInRange(range: Range, userId: string, userName: string,
        markId: string, color: string,
        options?: { type?: TCollaboratorMarkType; version?: number; className?: string; style?: Partial<CSSStyleDeclaration> }): void {
        const textNodes = this.getTextNodesInRange(range);
        textNodes.forEach(({ node, startOffset, endOffset }) => {
            const nodeRange = document.createRange();
            nodeRange.setStart(node, startOffset);
            nodeRange.setEnd(node, endOffset);

            // 检查文本是否已在另一个协作者的标记中
            const parentSpan = node.parentElement?.closest(".vditor-collaborator") as HTMLElement | null;
            if (parentSpan) {
                // 重叠部分：在现有 span 内部嵌套一个 inner span 显示第二条线
                this.wrapRangeNested(nodeRange, parentSpan, userId, userName, markId, color, options);
            } else {
                this.wrapRange(nodeRange, userId, userName, markId, color, options);
            }
        });
    }

    /**
     * 获取 range 中的所有文本节点及其在该节点内的偏移
     */
    private getTextNodesInRange(range: Range): Array<{ node: Text; startOffset: number; endOffset: number }> {
        const result: Array<{ node: Text; startOffset: number; endOffset: number }> = [];
        if (range.collapsed) { return result; }

        // 单文本节点内选区：最常见的场景（也是之前 bug 的根源）
        // commonAncestorContainer 是文本节点本身时，TreeWalker.firstChild() 返回 null
        if (range.startContainer.nodeType === 3) {
            // 快速路径：直接在 range 的起止文本节点间收集
            const startNode = range.startContainer as Text;
            const endNode = range.endContainer as Text;

            if (startNode === endNode) {
                // 单文本节点：直接返回
                result.push({ node: startNode, startOffset: range.startOffset, endOffset: range.endOffset });
                return result;
            }

            // 跨多个文本节点：需要遍历
            const root = range.commonAncestorContainer.nodeType === 3
                ? range.commonAncestorContainer.parentElement!
                : range.commonAncestorContainer;
            this.collectTextNodesInRange(root, range, startNode, endNode, result);
            return result;
        }

        // 元素级别选区：使用 TreeWalker 遍历
        const root = range.commonAncestorContainer as Element;
        this.collectTextNodesInRange(root, range, range.startContainer as Text, range.endContainer as Text, result);
        return result;
    }

    /**
     * 从 root 下遍历文本节点，收集在选区范围内的
     */
    private collectTextNodesInRange(
        root: Node, range: Range,
        startContainer: Text, endContainer: Text,
        result: Array<{ node: Text; startOffset: number; endOffset: number }>,
    ): void {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let foundStart = false;
        while (walker.nextNode()) {
            const textNode = walker.currentNode as Text;
            if (textNode === startContainer) {
                foundStart = true;
            }
            if (foundStart && range.intersectsNode(textNode)) {
                let start = 0;
                let end = textNode.textContent.length;
                if (textNode === startContainer) {
                    start = range.startOffset;
                }
                if (textNode === endContainer) {
                    end = range.endOffset;
                }
                if (start < end) {
                    result.push({ node: textNode, startOffset: start, endOffset: end });
                }
            }
            if (textNode === endContainer) {
                break;
            }
        }
    }

    /**
     * 在已有协作者 span 内部嵌套一个 inner span（重叠标记）
     * outer: 用户1的底线  inner: padding-bottom 将用户2的线下移，形成双线
     */
    private wrapRangeNested(range: Range, outerSpan: HTMLElement,
        userId: string, userName: string, markId: string, color: string,
        options?: { type?: TCollaboratorMarkType; version?: number; className?: string; style?: Partial<CSSStyleDeclaration> }): void {
        if (range.collapsed) { return; }

        const contents = range.extractContents();
        const innerSpan = this.createMarkSpan(userId, userName, markId, color, options);
        innerSpan.classList.add("vditor-collaborator--nested");
        innerSpan.appendChild(contents);
        range.insertNode(innerSpan);

        // 同时更新外层 span 添加重叠标记 CSS 类
        outerSpan.classList.add("vditor-collaborator--overlap");
    }

    /**
     * 对单个文本节点内的 range 进行包裹
     */
    private wrapRange(range: Range, userId: string, userName: string,
        markId: string, color: string,
        options?: { type?: TCollaboratorMarkType; version?: number; className?: string; style?: Partial<CSSStyleDeclaration> }): void {
        if (range.collapsed) { return; }

        const contents = range.extractContents();
        const span = this.createMarkSpan(userId, userName, markId, color, options);
        span.appendChild(contents);
        range.insertNode(span);
    }

    /**
     * 根据 offset 在指定 block 中定位并包裹文本
     * 当 blockIndex 为 undefined 时，使用全局跨 block 绝对偏移量定位
     */
    private wrapByOffset(blockIndex: number | undefined, startOffset: number, endOffset: number,
        userId: string, userName: string, markId: string, color: string,
        options?: { type?: TCollaboratorMarkType; version?: number; className?: string; style?: Partial<CSSStyleDeclaration> }): void {
        const blocks = this.vditor.wysiwyg.element.querySelectorAll('[data-block="0"]');

        if (blockIndex !== undefined) {
            // 指定 block 模式：在指定 block 内定位
            const block = blocks[blockIndex];
            if (!block) { return; }
            const range = this.createRangeFromOffsets(block, startOffset, endOffset);
            if (range) {
                this.wrapRange(range, userId, userName, markId, color, options);
            }
        } else {
            // 全局偏移量模式：跨 block 自动定位
            let globalOffset = 0;
            for (let i = 0; i < blocks.length; i++) {
                const blockStart = globalOffset;
                const blockLength = this.getBlockTextLength(blocks[i]);
                const blockEnd = blockStart + blockLength;

                if (startOffset < blockEnd && endOffset > blockStart) {
                    // 该 block 包含部分或全部标记范围
                    const localStart = Math.max(0, startOffset - blockStart);
                    const localEnd = Math.min(blockLength, endOffset - blockStart);
                    const range = this.createRangeFromOffsets(blocks[i], localStart, localEnd);
                    if (range) {
                        this.wrapRange(range, userId, userName, markId, color, options);
                    }
                }
                globalOffset = blockEnd;
                if (startOffset >= blockEnd) { continue; }
                if (endOffset <= blockEnd) { break; }
            }
        }
    }

    /**
     * 获取 block 的纯文本总长度
     */
    private getBlockTextLength(block: Element): number {
        let length = 0;
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            length += walker.currentNode.textContent.length;
        }
        return length;
    }

    /**
     * 在给定容器内根据起始/结束偏移量创建 Range
     */
    private createRangeFromOffsets(container: Element, startOffset: number, endOffset: number): Range | null {
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        let textOffset = 0;
        let startNode: Node | undefined;
        let endNode: Node | undefined;
        let startNodeOffset = 0;
        let endNodeOffset = 0;

        while (walker.nextNode()) {
            const nodeLength = walker.currentNode.textContent.length;
            if (startNode === undefined && textOffset <= startOffset
                && textOffset + nodeLength > startOffset) {
                startNode = walker.currentNode;
                startNodeOffset = startOffset - textOffset;
            }
            if (textOffset <= endOffset && textOffset + nodeLength >= endOffset) {
                endNode = walker.currentNode;
                endNodeOffset = endOffset - textOffset;
                break;
            }
            textOffset += nodeLength;
        }

        if (startNode && endNode) {
            const range = document.createRange();
            range.setStart(startNode, startNodeOffset);
            range.setEnd(endNode, endNodeOffset);
            return range;
        }
        return null;
    }

    /**
     * 获取指定 offset 范围内的文本内容（用作锚点）
     * 当 blockIndex 为 undefined 时，使用全局跨 block 绝对偏移量
     */
    private getTextByOffset(blockIndex: number | undefined, startOffset: number, endOffset: number): string {
        const blocks = this.vditor.wysiwyg.element.querySelectorAll('[data-block="0"]');

        if (blockIndex !== undefined) {
            // 指定 block 模式
            const block = blocks[blockIndex];
            if (!block) { return ""; }
            return this.getTextInBlockByOffsets(block, startOffset, endOffset);
        } else {
            // 全局偏移量模式
            let globalOffset = 0;
            const parts: string[] = [];
            for (let i = 0; i < blocks.length; i++) {
                const blockStart = globalOffset;
                const blockLength = this.getBlockTextLength(blocks[i]);
                const blockEnd = blockStart + blockLength;

                if (startOffset < blockEnd && endOffset > blockStart) {
                    const localStart = Math.max(0, startOffset - blockStart);
                    const localEnd = Math.min(blockLength, endOffset - blockStart);
                    parts.push(this.getTextInBlockByOffsets(blocks[i], localStart, localEnd));
                }
                globalOffset = blockEnd;
                if (endOffset <= blockEnd) { break; }
            }
            return parts.join("");
        }
    }

    /**
     * 在单个 block 内按偏移量提取文本
     */
    private getTextInBlockByOffsets(block: Element, startOffset: number, endOffset: number): string {
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        let textOffset = 0;
        const parts: string[] = [];

        while (walker.nextNode()) {
            const text = walker.currentNode.textContent;
            const nodeStart = textOffset;
            const nodeEnd = textOffset + text.length;

            if (nodeEnd > startOffset && nodeStart < endOffset) {
                const partStart = Math.max(0, startOffset - nodeStart);
                const partEnd = Math.min(text.length, endOffset - nodeStart);
                parts.push(text.substring(partStart, partEnd));
            }
            if (nodeEnd >= endOffset) { break; }
            textOffset = nodeEnd;
        }

        return parts.join("");
    }

    /**
     * 在 DOM 中查找指定文本并包裹为标记 span
     * 返回 true 表示找到并成功包裹
     */
    private findAndWrapText(container: HTMLElement, mark: ICollaboratorMarkStore): boolean {
        const text = mark.textAnchor;
        if (!text) { return false; }

        // 遍历文本节点查找匹配
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const textNode = walker.currentNode as Text;
            const nodeText = textNode.textContent;
            const index = nodeText.indexOf(text);
            if (index !== -1) {
                // 确保这个文本节点还没被包裹过
                if (textNode.parentElement?.classList.contains("vditor-collaborator")) {
                    continue;
                }
                const range = document.createRange();
                range.setStart(textNode, index);
                range.setEnd(textNode, index + text.length);
                this.wrapRange(range, mark.userId, mark.userName, mark.markId, mark.color, mark);
                return true;
            }
        }
        return false;
    }

    /**
     * 解包所有协作标记 span
     */
    private unwrapAllSpans(): void {
        this.vditor.wysiwyg.element.querySelectorAll(".vditor-collaborator").forEach(
            (el: HTMLElement) => {
                el.outerHTML = el.innerHTML;
            }
        );
    }

    /**
     * 创建标记 span 元素
     */
    private createMarkSpan(userId: string, userName: string,
        markId: string, color: string,
        options?: { type?: TCollaboratorMarkType; version?: number; className?: string; style?: Partial<CSSStyleDeclaration> }): HTMLElement {
        const span = document.createElement("span");
        span.className = "vditor-collaborator vditor-tooltipped vditor-tooltipped__n";
        span.setAttribute("data-collaborator-id", markId);
        span.setAttribute("data-collaborator-user", userId);
        span.setAttribute("aria-label", `编辑者: ${userName}`);
        span.style.setProperty("--collaborator-color", color);

        // 变更类型
        if (options?.type) {
            span.setAttribute("data-collaborator-type", options.type);
        }

        // 版本号
        if (options?.version !== undefined) {
            span.setAttribute("data-collaborator-version", String(options.version));
        }

        // 自定义 CSS 类名
        if (options?.className) {
            span.classList.add(options.className);
        }

        // 行内样式覆盖
        if (options?.style) {
            Object.keys(options.style).forEach((key) => {
                const value = (options.style as any)[key];
                if (value !== undefined && value !== null) {
                    span.style.setProperty(
                        key.replace(/([A-Z])/g, "-$1").toLowerCase(),
                        String(value)
                    );
                }
            });
        }

        return span;
    }
}

export { Collaboration };
