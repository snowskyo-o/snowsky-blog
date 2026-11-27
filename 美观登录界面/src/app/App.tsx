import { useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Cloud,
  ImagePlus,
  Menu,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

type UploadImage = {
  id: number;
  name: string;
  src: string;
  size: string;
};

const initialImages: UploadImage[] = [
  {
    id: 1,
    name: "雨后街角.jpg",
    src: "https://images.unsplash.com/photo-1494526585095-c41746248156?w=700&h=900&fit=crop&auto=format",
    size: "2.4 MB",
  },
  {
    id: 2,
    name: "蓝色时刻.jpg",
    src: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=700&h=900&fit=crop&auto=format",
    size: "3.1 MB",
  },
  {
    id: 3,
    name: "夏日列车.jpg",
    src: "https://images.unsplash.com/photo-1444723121867-7a241cacace9?w=700&h=900&fit=crop&auto=format",
    size: "1.8 MB",
  },
];

const today = new Date().toISOString().slice(0, 10);

export default function App() {
  const [images, setImages] = useState<UploadImage[]>(initialImages);
  const [dateMode, setDateMode] = useState<"now" | "custom">("now");
  const [date, setDate] = useState(today);
  const [tags, setTags] = useState(["生活切片", "夏日"]);
  const [tagInput, setTagInput] = useState("");
  const [description, setDescription] = useState(
    "雨停以后，城市像被重新冲洗了一遍。记录一些轻盈、安静的夏日瞬间。",
  );
  const [uploaded, setUploaded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const additions = Array.from(files)
      .filter((file) => file.type.startsWith("image/"))
      .map((file, index) => ({
        id: Date.now() + index,
        name: file.name,
        src: URL.createObjectURL(file),
        size: `${(file.size / 1024 / 1024).toFixed(1)} MB`,
      }));
    setImages((current) => [...current, ...additions]);
    setUploaded(false);
  };

  const addTag = () => {
    const next = tagInput.trim();
    if (next && !tags.includes(next)) setTags((current) => [...current, next]);
    setTagInput("");
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-background font-['Noto_Sans_SC'] text-foreground selection:bg-primary selection:text-primary-foreground">
      <div className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(rgba(89,78,125,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(89,78,125,0.055)_1px,transparent_1px)] [background-size:56px_56px]" />
      <div className="pointer-events-none absolute -right-28 top-40 h-72 w-72 rounded-full border border-primary/25" />
      <div className="pointer-events-none absolute -right-12 top-56 h-40 w-40 rounded-full border border-[#ff9ab8]/35" />

      <header className="relative z-20 mx-auto flex max-w-[1480px] items-center justify-between px-5 py-6 sm:px-8 lg:px-12">
        <div className="flex items-center gap-3">
          <div className="relative grid h-10 w-10 place-items-center rounded-full border border-foreground bg-primary shadow-[3px_3px_0_#2e2840]">
            <Cloud size={20} strokeWidth={2} />
            <Sparkles className="absolute -right-1 -top-1 text-[#ff6f9f]" size={14} fill="currentColor" />
          </div>
          <div>
            <div className="font-['Barlow_Condensed'] text-[22px] font-bold uppercase leading-none tracking-[0.08em]">
              Sora Drop
            </div>
            <div className="mt-1 text-[9px] font-medium uppercase tracking-[0.28em] text-muted-foreground">
              personal image relay
            </div>
          </div>
        </div>

        <div className="hidden items-center gap-8 text-xs font-medium text-muted-foreground md:flex">
          <span className="text-foreground">新上传</span>
          <span>图片集</span>
          <span>传输记录</span>
          <span className="h-4 w-px bg-border" />
          <button className="flex items-center gap-2 transition-colors hover:text-foreground">
            <span className="h-2 w-2 rounded-full bg-[#66c9a6]" />
            远端已连接
          </button>
        </div>
        <button className="grid h-10 w-10 place-items-center rounded-full border border-border bg-white/60 md:hidden">
          <Menu size={18} />
        </button>
      </header>

      <section className="relative z-10 mx-auto grid max-w-[1480px] grid-cols-1 gap-x-14 px-5 pb-10 pt-5 sm:px-8 lg:grid-cols-[minmax(0,1.45fr)_minmax(330px,0.55fr)] lg:px-12 lg:pt-10">
        <div>
          <div className="mb-7 flex items-end justify-between gap-5">
            <div>
              <div className="mb-3 flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.3em] text-primary-foreground/70">
                <span className="h-px w-10 bg-primary-foreground/40" />
                Upload / 01
              </div>
              <h1 className="font-['Barlow_Condensed'] text-[clamp(3.8rem,8vw,7.8rem)] font-semibold uppercase leading-[0.78] tracking-[-0.035em]">
                Send a little
                <span className="ml-3 inline-block font-light text-primary-foreground/35">light.</span>
              </h1>
              <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground">
                把此刻送到你的远端图片集。选择图片，补充一点关于它们的故事，然后轻轻放手。
              </p>
            </div>
            <div className="hidden pb-2 xl:block">
              <svg width="152" height="76" viewBox="0 0 152 76" fill="none" aria-hidden="true">
                <path d="M2 60C31 14 66 14 88 38C102 53 123 53 150 16" stroke="#7367F0" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M132 17L150 16L143 32" stroke="#7367F0" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="61" cy="27" r="4" fill="#FF8CB3" />
              </svg>
            </div>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              addFiles(event.dataTransfer.files);
            }}
            className={`relative min-h-[360px] border-y transition-colors duration-300 ${
              dragging ? "border-primary bg-primary/5" : "border-border"
            }`}
          >
            <div className="flex items-center justify-between py-4">
              <div className="flex items-center gap-3">
                <span className="font-['Barlow_Condensed'] text-2xl font-semibold">SELECTED</span>
                <span className="grid h-6 min-w-6 place-items-center rounded-full bg-foreground px-1.5 text-[10px] text-background">
                  {String(images.length).padStart(2, "0")}
                </span>
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="group flex items-center gap-2 text-xs font-semibold text-primary-foreground transition-colors hover:text-primary"
              >
                <Plus size={15} className="transition-transform group-hover:rotate-90" />
                添加更多
              </button>
              <input
                ref={fileInputRef}
                className="hidden"
                type="file"
                multiple
                accept="image/*"
                onChange={(event) => addFiles(event.target.files)}
              />
            </div>

            {images.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 pb-5 sm:grid-cols-3">
                {images.map((image, index) => (
                  <motion.figure
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    key={image.id}
                    className={`group relative overflow-hidden bg-muted ${
                      index === 1 ? "translate-y-4" : ""
                    }`}
                  >
                    <img
                      src={image.src}
                      alt={image.name}
                      className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.035]"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-[#29223c]/90 via-[#29223c]/45 to-transparent p-3 pt-12 text-white">
                      <div className="min-w-0">
                        <figcaption className="truncate text-xs font-medium">{image.name}</figcaption>
                        <p className="mt-0.5 text-[9px] text-white/60">{image.size}</p>
                      </div>
                      <button
                        onClick={() => setImages((current) => current.filter((item) => item.id !== image.id))}
                        aria-label={`删除 ${image.name}`}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 backdrop-blur-md transition-colors hover:bg-[#ff6f9f]"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <span className="absolute left-3 top-3 font-['Barlow_Condensed'] text-lg text-white drop-shadow">
                      0{index + 1}
                    </span>
                  </motion.figure>
                ))}
              </div>
            ) : (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[300px] w-full flex-col items-center justify-center gap-4 text-center"
              >
                <span className="grid h-16 w-16 place-items-center rounded-full border border-dashed border-primary bg-primary/10 text-primary-foreground">
                  <ImagePlus size={25} />
                </span>
                <span className="text-sm font-medium">选择图片或拖放到这里</span>
                <span className="text-xs text-muted-foreground">JPG、PNG、WEBP · 最多 20 张</span>
              </button>
            )}
          </div>
        </div>

        <aside className="relative mt-12 lg:mt-0 lg:border-l lg:border-border lg:pl-10">
          <div className="absolute -left-[5px] top-0 hidden h-[9px] w-[9px] rounded-full border-2 border-background bg-primary lg:block" />
          <div className="mb-8 flex items-center justify-between">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-muted-foreground">Batch details / 02</p>
              <h2 className="mt-2 font-['Barlow_Condensed'] text-3xl font-semibold uppercase">这一次的故事</h2>
            </div>
            <span className="font-['Barlow_Condensed'] text-5xl font-light text-foreground/10">02</span>
          </div>

          <div className="space-y-8">
            <div>
              <label className="mb-3 flex items-center gap-2 text-xs font-semibold">
                <CalendarDays size={15} className="text-primary" />
                上传日期
              </label>
              <div className="grid grid-cols-2 border border-border bg-white/40 p-1">
                <button
                  onClick={() => setDateMode("now")}
                  className={`py-2.5 text-xs transition-all ${dateMode === "now" ? "bg-foreground text-background shadow-sm" : "text-muted-foreground"}`}
                >
                  使用今天
                </button>
                <button
                  onClick={() => setDateMode("custom")}
                  className={`py-2.5 text-xs transition-all ${dateMode === "custom" ? "bg-foreground text-background shadow-sm" : "text-muted-foreground"}`}
                >
                  选择日期
                </button>
              </div>
              {dateMode === "custom" && (
                <motion.input
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 44 }}
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  className="mt-2 w-full border-b border-border bg-transparent px-1 text-sm outline-none focus:border-primary"
                />
              )}
            </div>

            <div>
              <label className="mb-3 block text-xs font-semibold">标签</label>
              <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
                {tags.map((tag) => (
                  <span key={tag} className="flex items-center gap-1.5 rounded-full bg-[#e9e5ff] px-3 py-1.5 text-[11px] font-medium text-[#5548b8]">
                    #{tag}
                    <button onClick={() => setTags((current) => current.filter((item) => item !== tag))}>
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <input
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="+ 新标签"
                  className="min-w-20 flex-1 bg-transparent py-1 text-xs outline-none placeholder:text-muted-foreground"
                />
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between">
                <label className="text-xs font-semibold">描述</label>
                <span className="text-[10px] text-muted-foreground">{description.length} / 200</span>
              </div>
              <textarea
                value={description}
                maxLength={200}
                onChange={(event) => setDescription(event.target.value)}
                className="min-h-28 w-full resize-none border-b border-border bg-transparent pb-3 text-sm leading-7 outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
                placeholder="写下关于这组图片的故事……"
              />
            </div>
          </div>

          <div className="mt-10">
            <button
              onClick={() => {
                if (images.length) {
                  setUploaded(true);
                  window.setTimeout(() => setUploaded(false), 3200);
                }
              }}
              disabled={!images.length}
              className="group relative flex w-full items-center justify-between overflow-hidden bg-primary px-6 py-5 text-primary-foreground shadow-[5px_5px_0_#2e2840] transition-all hover:-translate-y-0.5 hover:shadow-[7px_7px_0_#2e2840] active:translate-y-1 active:shadow-[2px_2px_0_#2e2840] disabled:opacity-40"
            >
              <span>
                <span className="block text-left text-sm font-bold">上传到图片集</span>
                <span className="mt-1 block text-left text-[9px] uppercase tracking-[0.22em] opacity-60">
                  {images.length} files · {dateMode === "now" ? today : date}
                </span>
              </span>
              <span className="grid h-10 w-10 place-items-center rounded-full border border-primary-foreground/25 transition-transform group-hover:rotate-45">
                <ArrowUpRight size={18} />
              </span>
            </button>
            <p className="mt-4 text-center text-[10px] leading-5 text-muted-foreground">
              图片仅会传输到你已连接的私人服务器
            </p>
          </div>
        </aside>
      </section>

      {uploaded && (
        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 bg-foreground px-5 py-3 text-sm text-background shadow-2xl"
        >
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#69d4ae] text-foreground">
            <Check size={14} strokeWidth={3} />
          </span>
          批次已进入上传队列
        </motion.div>
      )}

      <div className="pointer-events-none fixed bottom-0 left-0 h-32 w-32 overflow-hidden opacity-50">
        <svg viewBox="0 0 130 130" fill="none">
          <path d="M-18 110C27 75 47 19 108 5" stroke="#FF8CB3" strokeWidth="2" />
          <path d="M-5 126C32 91 71 72 128 70" stroke="#7367F0" strokeWidth="1" strokeDasharray="5 7" />
          <circle cx="91" cy="18" r="5" fill="#FFCD5D" />
        </svg>
      </div>
    </main>
  );
}
