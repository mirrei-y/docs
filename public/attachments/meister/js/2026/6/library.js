(async function() {
    /**
     * 元の fetch 関数
     */
    const originalFetch = window.fetch;
    /**
     * 元の setInterval 関数
     */
    const originalSetInterval = window.setInterval;
    /**
     * リクエストキュー
     * @type {{ x: number; y: number; color: string; }[]}
     */
    let queue = [];
    /**
     * リクエストキュー Promise
     * @type {Promise<void> | null}
     */
    let queuePromise = null;
    /**
     * GET リクエストの結果をキャッシュする期間（ミリ秒）
     */
    const GET_CACHE_DURATION = 1_000;
    /**
     * キャッシュしたピクセル一覧のレスポンス
     * @type {Promise<Response> | null}
     */
    let cachedPixelListResponse = null;
    /**
     * 最後にピクセル一覧の取得を開始した時刻（ミリ秒）
     * @type {number}
     */
    let lastPixelFetchAt = 0;

    /**
     * 指定された期間待ちます。
     * @param {number} milliseconds 期間（ミリ秒）
     */
    async function wait(milliseconds) {
        return await new Promise(resolve => setTimeout(resolve, milliseconds));
    }

    /**
     * ピクセル情報を取得します。
     * 短時間に何度も呼び出された場合は、取得済みのレスポンスを返します。
     * @param {RequestInfo | URL} input リクエスト URL
     * @param {RequestInit | undefined} init リクエストの設定
     * @returns {Promise<Response>} ピクセル情報のレスポンス
     */
    async function fetchPixels(input, init) {
        if (cachedPixelListResponse && Date.now() - lastPixelFetchAt < GET_CACHE_DURATION) {
            return (await cachedPixelListResponse).clone();
        }

        lastPixelFetchAt = Date.now();
        cachedPixelListResponse = originalFetch(input, init);

        return (await cachedPixelListResponse).clone();
    }

    /**
     * 上書きする fetch 関数
     * @param {RequestInfo | URL} input
     * @param {RequestInit | undefined} init
     */
    async function fetch(input, init) {
        const url = new URL(input);
        if ((init?.method ?? "GET") === "GET" && url.href.startsWith("https://docs.mirrei.dev/api/meister/js/2026/pixels")) {
            return await fetchPixels(input, init);
        } else if (init?.method === "PUT" && url.href.startsWith("https://docs.mirrei.dev/api/meister/js/2026/pixels/")) {
            const [_, xStr, yStr] = /\/pixels\/(\d+)\/(\d+)$/.exec(url.href) ?? [];
            const x = parseInt(xStr ?? "-1");
            const y = parseInt(yStr ?? "-1");
            if (x === -1 || y === -1) throw new Error("ライブラリエラー: X, Y 座標が読み取れませんでした。");
            if (!(x >= 0 && x < 100 && y >= 0 && y < 50)) throw new Error("ライブラリエラー: X, Y 座標がキャンバスの範囲外です。");

            const request = new Request(input, init);
            const text = await request.text();
            if (text[0] !== "#") throw new Error("ライブラリエラー: #AABBCC の RGB フォーマットで指定してください。");

            addToQueue(x, y, text);
            return new Response(null, { status: 201 });
        } else {
            throw new Error("ライブラリエラー: 講義用仮想エンドポイント以外にはアクセスできません。");
        }
    }
    window.fetch = fetch;

    /**
     * 上書きする setInterval 関数
     * @param {Function} handler ハンドラ
     * @param {number} timeout 時間
     */
    function setInterval(handler, timeout) {
        const timeout_ = typeof timeout !== "number" ? 0 : timeout;
        if (timeout_ < 500) throw new Error("ライブラリエラー: 500ms 未満の同期間隔が指定されました。");
        handler(); // NOTE: 標準外の挙動だが、一度呼んであげるのがよい
        return originalSetInterval(() => {
            if (document.hidden) return; // NOTE: タブが非アクティブのときは呼ばない
            handler();
        }, timeout_);
    }
    window.setInterval = setInterval;

    /**
     * 更新反映キューに追加します。
     * @param {number} x キャンバスX座標
     * @param {number} y キャンバスY座標
     * @param {string} color 色
     */
    function addToQueue(x, y, color) {
        queue.push({ x, y, color });

        if (!queuePromise) queuePromise = new Promise(async (resolve) => {
            while (queue.length > 0) {
                console.debug(queue);

                try {
                    await originalFetch("https://docs.mirrei.dev/api/meister/js/2026/pixels", {
                        method: "POST",
                        body: JSON.stringify(queue)
                    });
                    queue = [];
                } catch (e) {
                    console.error("ライブラリエラー: キューの処理に失敗しました:", e);
                    break;
                } finally {
                    await wait(500);
                }
            }

            queuePromise = null;
            resolve();
        });
    }
})();
