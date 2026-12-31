// 內建案例。sample: true 是示範資料（圖庫照片、示範色號），正式上線前換成店家的真實案例。
const TONES = {
  white: "白色", cream: "米色", grey: "灰色", dark: "深灰", black: "黑色", wood: "木紋", stone: "石紋", other: "其他顏色",
};

const CATEGORIES = ["廚房", "衣櫃", "玄關櫃", "電視櫃", "其他系統櫃"];

const SEED_CASES = [
  {
    id: 1, title: "L 型白色廚房", category: "廚房",
    countertop: "白色檯面", countertopTone: "white", door: "白色門板", doorTone: "white",
    stove: "三口瓦斯爐", dishDryer: "嵌入式烘碗機", sink: "不鏽鋼大單槽附瀝水盤", faucet: "鵝頸龍頭",
    note: "白色門板配白色檯面，吊櫃下方加了工作燈，洗菜備料時光線很夠。\n\n水槽是加寬大單槽，附可移動瀝水盤，洗好的碗盤直接放著滴水。",
    photos: ["img/case1-1.jpg", "img/case1-2.jpg", "img/case1-3.jpg", "img/case1-4.jpg"],
  },
  {
    id: 2, sample: true, title: "深灰門板配白檯面", category: "廚房",
    countertop: "人造石／雪白 C-101", countertopTone: "white", door: "霧面門板／深灰 D-205", doorTone: "dark",
    handle: "金色長把手", sink: "不鏽鋼單槽",
    note: "下櫃用深灰色，上方留白不做滿，廚房看起來比較寬。深色門板耐看，配白檯面不會太暗。",
    photos: ["img/darkgrey.jpg"],
  },
  {
    id: 3, sample: true, title: "木紋門板中島廚房", category: "廚房",
    countertop: "石英石／純白 C-110", countertopTone: "white", door: "木紋門板／淺橡木 D-312", doorTone: "wood",
    handle: "隱藏式把手", otherEquipment: "中島吧檯\n嵌入式烤箱",
    note: "木紋配白色，溫暖又好整理。中島可以備料，也可以讓家人坐著吃早餐。",
    photos: ["img/oak.jpg"],
  },
  {
    id: 4, sample: true, title: "白門板配灰石紋檯面", category: "廚房",
    countertop: "石英石／灰石紋 C-226", countertopTone: "stone", door: "亮面門板／亮白 D-101", doorTone: "white",
    stove: "嵌入式瓦斯爐", otherEquipment: "嵌入式微波爐",
    note: "石紋檯面不容易看出水漬，適合每天開伙的家庭。白色亮面門板一擦就乾淨。",
    photos: ["img/whitegrey.jpg"],
  },
  {
    id: 5, sample: true, title: "淺灰門板古典廚房", category: "廚房",
    countertop: "石英石／雪白 C-101", countertopTone: "white", door: "線板門板／淺灰 D-203", doorTone: "grey",
    handle: "金色長把手", sink: "不鏽鋼雙槽", faucet: "伸縮龍頭",
    note: "淺灰色線板門，比全白多一點變化。雙槽可以一邊洗菜、一邊洗碗。",
    photos: ["img/grey.jpg"],
  },
  {
    id: 6, sample: true, title: "鐵灰亮面大廚房", category: "廚房",
    countertop: "石英石／白底石紋 C-230", countertopTone: "stone", door: "亮面門板／鐵灰 D-208", doorTone: "dark",
    rangeHood: "直立式油煙機", otherEquipment: "櫃下燈條",
    note: "吊櫃下方加燈條，切菜看得清楚。檯面延伸到側邊落地，整體很大器。",
    photos: ["img/iron.jpg"],
  },
  {
    id: 7, sample: true, title: "木紋對開門衣櫃", category: "衣櫃",
    door: "木紋門板／柚木 D-330", doorTone: "wood", handle: "溝槽式把手",
    note: "把手做在門板上，沒有凸出來，走過去不會勾到衣服。",
    photos: ["img/wardrobe.jpg"],
  },
  {
    id: 8, sample: true, title: "木紋電視牆矮櫃", category: "電視櫃",
    door: "木紋門板／胡桃 D-335", doorTone: "wood",
    note: "整面木紋牆配懸空矮櫃，下方好掃地，也可以當椅子坐。",
    photos: ["img/tv.jpg"],
  },
  {
    id: 9, sample: true, title: "淺木紋收納高櫃", category: "其他系統櫃",
    door: "木紋門板／淺灰橡 D-315", doorTone: "wood",
    note: "中間開放格放常用的東西，兩側有門的地方收雜物。",
    photos: ["img/tallwood.jpg"],
  },
];
