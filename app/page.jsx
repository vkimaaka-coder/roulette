"use client";
import { useEffect, useRef, useState } from "react";

const RED = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const colorOf = n => n === 0 ? "green" : RED.has(n) ? "red" : "black";
const fmt = n => `${n.toFixed(1)}%`;

export default function Home() {
  const [history, setHistory] = useState([]);
  const [range, setRange] = useState(50);
  const [manual, setManual] = useState("");
  const [bankroll, setBankroll] = useState("100");
  const [stake, setStake] = useState("1");
  const [strategy, setStrategy] = useState("flat");
  const [loaded, setLoaded] = useState(false);
  const [ocrStatus, setOcrStatus] = useState("");
  const [ocrCandidates, setOcrCandidates] = useState([]);
  const [screenActive, setScreenActive] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const workerRef = useRef(null);
  const scanTimerRef = useRef(null);
  const scanBusyRef = useRef(false);
  const lastScanRef = useRef("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("roulette-history") || "[]");
      if (Array.isArray(saved)) setHistory(saved.filter(n => Number.isInteger(n) && n >= 0 && n <= 36));
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem("roulette-history", JSON.stringify(history));
  }, [history, loaded]);

  const add = n => setHistory(h => [...h, n]);

  const addManual = () => {
    const n = Number(manual);
    if (manual.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 36) {
      add(n);
      setManual("");
    }
  };

  const parseNumbers = text => (text.match(/\b\d{1,2}\b/g) || [])
    .map(Number)
    .filter(n => Number.isInteger(n) && n >= 0 && n <= 36);

  const readScreenshot = async file => {
    if (!file) return;
    setOcrStatus("Đang đọc ảnh…");
    setOcrCandidates([]);
    let worker;
    try {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("eng");
      const result = await worker.recognize(file);
      const tokens = parseNumbers(result.data.text);
      setOcrCandidates(tokens);
      setOcrStatus(tokens.length
        ? `Đã nhận diện ${tokens.length} số có thể hợp lệ. Hãy kiểm tra thứ tự và số trước khi lưu.`
        : "Không nhận diện được số rõ ràng. Hãy thử ảnh cắt sát vùng lịch sử kết quả.");
    } catch {
      setOcrStatus("Không đọc được ảnh. Anh có thể nhập số thủ công.");
    } finally {
      if (worker) await worker.terminate();
    }
  };

  const stopScreenReader = async (showMessage = true) => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (workerRef.current) {
      try { await workerRef.current.terminate(); } catch {}
      workerRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setScreenActive(false);
    if (showMessage) setOcrStatus("Đã dừng chia sẻ màn hình.");
  };

  const startScreenReader = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setOcrStatus("Trình duyệt này không hỗ trợ chia sẻ màn hình. Hãy dùng Chrome trên máy tính.");
      return;
    }
    setOcrStatus("Hãy chọn tab Danske Spil trong cửa sổ chia sẻ của Chrome…");
    let stream;
    try {
      // Must be called directly from the user's button click.
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 5 },
        audio: false
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      const { createWorker } = await import("tesseract.js");
      workerRef.current = await createWorker("eng");
      lastScanRef.current = "";
      setScreenActive(true);
      setOcrStatus("Đã kết nối màn hình. Đang quét mỗi 5 giây; hãy kiểm tra các số nhận diện trước khi lưu.");

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => {
          stopScreenReader(false);
          setOcrStatus("Chia sẻ màn hình đã kết thúc.");
        }, { once: true });
      }
    } catch (error) {
      if (stream) stream.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      if (workerRef.current) {
        try { await workerRef.current.terminate(); } catch {}
        workerRef.current = null;
      }
      setScreenActive(false);
      setOcrStatus(error?.name === "NotAllowedError"
        ? "Anh chưa cấp quyền chia sẻ màn hình hoặc đã hủy thao tác."
        : "Không thể bắt đầu đọc màn hình. Hãy thử lại bằng Chrome và kiểm tra quyền chia sẻ.");
    }
  };

  useEffect(() => {
    if (!screenActive || !streamRef.current) return;

    let cancelled = false;
    const scan = async () => {
      if (cancelled || scanBusyRef.current || !workerRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      scanBusyRef.current = true;
      try {
        const canvas = document.createElement("canvas");
        // Downscale large desktop captures to make OCR faster.
        const scale = Math.min(1, 1500 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const context = canvas.getContext("2d");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (!blob || cancelled || !workerRef.current) return;
        const result = await workerRef.current.recognize(blob);
        if (cancelled) return;
        const tokens = parseNumbers(result.data.text);
        const signature = tokens.join(",");
        if (tokens.length && signature !== lastScanRef.current) {
          lastScanRef.current = signature;
          setOcrCandidates(tokens);
          setOcrStatus(`Quét được ${tokens.length} số có thể hợp lệ. Kiểm tra nội dung và thứ tự rồi bấm “Thêm các số đã kiểm tra”.`);
        } else if (!tokens.length) {
          setOcrStatus("Đang chia sẻ màn hình nhưng chưa đọc được số. Hãy đưa vùng lịch sử kết quả vào khung nhìn rõ hơn.");
        }
      } catch {
        if (!cancelled) setOcrStatus("Lỗi khi quét màn hình. Anh có thể dừng rồi bắt đầu chia sẻ lại.");
      } finally {
        scanBusyRef.current = false;
      }
    };

    const video = videoRef.current;
    if (video && streamRef.current && video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
      video.play().catch(() => {});
    }
    scanTimerRef.current = setInterval(scan, 5000);
    const firstScan = setTimeout(scan, 1200);

    return () => {
      cancelled = true;
      clearTimeout(firstScan);
      if (scanTimerRef.current) {
        clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [screenActive]);

  useEffect(() => () => {
    if (scanTimerRef.current) clearInterval(scanTimerRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
    if (workerRef.current) workerRef.current.terminate();
  }, []);

  const data = history.slice(-range);
  const counts = Array.from({length:37}, (_,n) => ({n, count:data.filter(x=>x===n).length}));
  const sorted = [...counts].sort((a,b)=>b.count-a.count || a.n-b.n);
  const reds = data.filter(n=>colorOf(n)==="red").length;
  const blacks = data.filter(n=>colorOf(n)==="black").length;
  const greens = data.filter(n=>n===0).length;
  const evens = data.filter(n=>n!==0 && n%2===0).length;
  const odds = data.filter(n=>n%2===1).length;
  const dozens = [data.filter(n=>n>=1&&n<=12).length,data.filter(n=>n>=13&&n<=24).length,data.filter(n=>n>=25&&n<=36).length];
  const cols = [data.filter(n=>n!==0&&n%3===1).length,data.filter(n=>n!==0&&n%3===2).length,data.filter(n=>n!==0&&n%3===0).length];
  const pct = n => data.length ? fmt(n/data.length*100) : "—";
  const expected = Number(stake) * (strategy==="martingale" ? 2 : 1);
  const theoretical = (1/37*100).toFixed(2);

  return <main className="shell">
    <header className="top">
      <div><div className="eyebrow">PRIVATE ANALYTICS · EUROPEAN WHEEL</div><h1>Roulette <span>Analyzer</span></h1><p className="sub">Bảng điều khiển thống kê và mô phỏng chiến lược</p></div>
      <div className="lock">🔒 PRIVATE</div>
    </header>

    <section className="hero">
      <div><div className="eyebrow">SESSION OVERVIEW</div><div className="big">{history.length}</div><div className="muted">Tổng số vòng đã ghi nhận trên thiết bị này</div></div>
      <div className="heroStat"><span>House edge</span><b>2.70%</b><small>European roulette · cược ngoài tiêu chuẩn</small></div>
      <div className="heroStat"><span>Xác suất số đơn</span><b>{theoretical}%</b><small>Mỗi số từ 0 đến 36 mỗi vòng</small></div>
    </section>

    <section className="panel">
      <div className="sectionHead"><div><div className="eyebrow">01 / INPUT</div><h2>Nhập kết quả vòng quay</h2></div><button className="ghost" onClick={()=>{if(confirm("Xóa toàn bộ lịch sử trên thiết bị này?"))setHistory([])}}>Xóa lịch sử</button></div>
      <div className="numberGrid">{Array.from({length:37},(_,n)=><button key={n} className={`number ${colorOf(n)}`} onClick={()=>add(n)}>{n}</button>)}</div>
      <div className="manual"><input aria-label="Nhập số" type="number" min="0" max="36" placeholder="Nhập số 0–36" value={manual} onChange={e=>setManual(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addManual()}/><button className="primary" onClick={addManual}>Thêm kết quả</button></div>

      <div className="ocrBox">
        <div><b>Đọc kết quả từ màn hình Danske Spil</b><p className="hint">Bấm bắt đầu, chọn tab Danske Spil trong hộp thoại Chrome. App quét ảnh màn hình mỗi 5 giây. OCR có thể đọc nhầm số trên bàn roulette hoặc nội dung khác, vì vậy hãy kiểm tra trước khi lưu.</p></div>
        <div className="actions">
          {!screenActive
            ? <button className="primary" onClick={startScreenReader}>Bắt đầu đọc màn hình</button>
            : <button className="ghost" onClick={()=>stopScreenReader()}>Dừng đọc màn hình</button>}
        </div>
        <video ref={videoRef} muted playsInline aria-hidden="true" style={{position:"fixed",left:"-10000px",top:0,width:"2px",height:"2px",opacity:0,pointerEvents:"none"}} />
        <div className="actions">
          <label className="hint">Hoặc tải ảnh chụp màn hình: <input type="file" accept="image/*" onChange={e=>readScreenshot(e.target.files?.[0])}/></label>
        </div>
        {ocrStatus && <p className="hint" aria-live="polite">{ocrStatus}</p>}
        {!!ocrCandidates.length && <>
          <p className="hint">Các số OCR nhận diện được (kiểm tra thứ tự trước khi thêm):</p>
          <div className="history">{ocrCandidates.map((n,i)=><span className={`ball ${colorOf(n)}`} key={`${i}-${n}`}>{n}</span>)}</div>
          <div className="actions">
            <button className="primary" onClick={()=>{setHistory(h=>[...h,...ocrCandidates]);setOcrCandidates([]);setOcrStatus("Đã thêm các số đã xác nhận vào lịch sử.");}}>Thêm các số đã kiểm tra</button>
            <button className="ghost" onClick={()=>setOcrCandidates([])}>Bỏ qua</button>
          </div>
        </>}
      </div>
      <p className="hint">Chạm vào một số để thêm nhanh. Lịch sử được lưu trong trình duyệt hiện tại.</p>
    </section>

    <section className="panel">
      <div className="sectionHead"><div><div className="eyebrow">02 / ANALYTICS</div><h2>Phân tích lịch sử</h2></div><select value={range} onChange={e=>setRange(Number(e.target.value))}><option value="20">20 vòng gần nhất</option><option value="50">50 vòng gần nhất</option><option value="100">100 vòng gần nhất</option><option value="200">200 vòng gần nhất</option></select></div>
      <div className="metrics">
        <Metric label="Đỏ" value={pct(reds)} count={reds} tone="red"/>
        <Metric label="Đen" value={pct(blacks)} count={blacks} tone="black"/>
        <Metric label="Số 0" value={pct(greens)} count={greens} tone="green"/>
        <Metric label="Chẵn" value={pct(evens)} count={evens}/>
        <Metric label="Lẻ" value={pct(odds)} count={odds}/>
      </div>
      <div className="twoCol">
        <div><h3>Tần suất số 0–36</h3><div className="bars">{counts.map(({n,count})=><div className="barRow" key={n}><span className={`miniBall ${colorOf(n)}`}>{n}</span><div className="track"><div className="fill" style={{width:`${data.length?count/Math.max(1,...counts.map(x=>x.count))*100:0}%`}}/></div><b>{count}</b></div>)}</div></div>
        <div><h3>Top số xuất hiện nhiều</h3><div className="rank">{sorted.slice(0,7).map(({n,count},i)=><div className="rankRow" key={n}><span className="rankNum">{i+1}</span><span className={`ball ${colorOf(n)}`}>{n}</span><div><b>{count} lần</b><small>{pct(count)} trong mẫu</small></div></div>)}</div>
          <h3 className="subhead">Phân bố tá</h3>{dozens.map((v,i)=><div className="dist" key={i}><span>{i+1}st 12</span><div className="track"><div className="fill" style={{width:`${data.length?v/data.length*100:0}%`}}/></div><b>{v}</b></div>)}
          <h3 className="subhead">Phân bố cột</h3>{cols.map((v,i)=><div className="dist" key={i}><span>Cột {i+1}</span><div className="track"><div className="fill" style={{width:`${data.length?v/data.length*100:0}%`}}/></div><b>{v}</b></div>)}
        </div>
      </div>
      <h3>Lịch sử gần nhất</h3><div className="history">{history.slice(-30).reverse().map((n,i)=><span className={`ball ${colorOf(n)}`} key={`${history.length-i}-${i}`}>{n}</span>)}{!history.length&&<p className="muted">Chưa có dữ liệu. Hãy nhập kết quả để bắt đầu.</p>}</div>
    </section>

    <section className="panel">
      <div className="eyebrow">03 / RISK LAB</div><h2>Mô phỏng quản lý vốn</h2>
      <div className="formGrid">
        <label>Vốn mô phỏng<input type="number" min="0" value={bankroll} onChange={e=>setBankroll(e.target.value)}/></label>
        <label>Cược cơ sở<input type="number" min="0" value={stake} onChange={e=>setStake(e.target.value)}/></label>
        <label>Chiến lược<select value={strategy} onChange={e=>setStrategy(e.target.value)}><option value="flat">Flat betting – cược cố định</option><option value="martingale">Martingale – tăng gấp đôi sau thua</option></select></label>
      </div>
      <div className="simulation"><div><span>Mức cược mô phỏng kế tiếp</span><b>{Number.isFinite(expected)?expected.toFixed(2):"0.00"}</b></div><div><span>Số đơn: xác suất trúng mỗi vòng</span><b>1 / 37</b></div><div><span>Vốn nhập vào</span><b>{Number(bankroll||0).toFixed(2)}</b></div></div>
      <p className="warning">Mô phỏng chỉ minh họa quy tắc đặt cược, không tạo lợi thế dự đoán. Martingale không loại bỏ lợi thế nhà cái và có thể khiến vốn cạn nhanh.</p>
    </section>

    <footer>Roulette Analyzer Private · Dữ liệu chỉ lưu trong trình duyệt · Chơi có trách nhiệm</footer>
  </main>;
}

function Metric({label,value,count,tone=""}) {
  return <div className="metric"><span>{label}</span><b className={tone}>{value}</b><small>{count} lượt</small></div>;
}
