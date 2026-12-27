import React, { useEffect, useRef, useState } from 'react';
import type { DirectionMode, InputDataset, Lang, MarkerSummary, PlanConstraints } from '../types/cutting';
import { LiveNestingSimulator, type SimStage } from './LiveNestingSimulator';
import { soundEngine } from '../services/soundEngine';
import { pick, say, type LocalText } from '../i18n/text';

/** A plain string is a name or a code that reads the same in both languages */
type Text = LocalText | string;
type PersonaId = 'director' | 'cad' | 'cutter' | 'engine';

interface DemoStep {
  shortLabel: Text;
  speaker: PersonaId;
  headline: Text;
  body: Text;
  simStage: SimStage;
  tag: Text;
  cardTitle: Text;
  cardFootnote: Text;
  metrics: { label: Text; value: Text }[];
}

interface DemoScenario {
  id: string;
  badge: Text;
  title: Text;
  subtitle: Text;
  sampleId: string;
  directionMode: DirectionMode;
  steps: DemoStep[];
}

const PERSONAS: Record<PersonaId, { name: Text; role: Text }> = {
  director: { name: { vi: 'Nguyễn Minh Quân', en: 'Nguyen Minh Quan' }, role: { vi: 'Giám đốc sản xuất', en: 'Production director' } },
  cad: { name: { vi: 'Trần Thảo Vy', en: 'Tran Thao Vy' }, role: { vi: 'Kỹ sư giác sơ đồ CAD', en: 'CAD marker engineer' } },
  cutter: { name: { vi: 'Lê Hoàng Nam', en: 'Le Hoang Nam' }, role: { vi: 'Tổ trưởng phòng cắt', en: 'Cutting room lead' } },
  engine: { name: 'TesseraX Sparrow-NFP v2', role: { vi: 'Hệ thống tự động hóa', en: 'Automation system' } },
};

const SCENARIOS: DemoScenario[] = [
  {
    id: 'ppj-810',
    badge: { vi: 'TRƯỜNG HỢP 1 · ĐƠN HÀNG ĐA CỠ', en: 'CASE 1 · MULTI-SIZE ORDER' },
    title: { vi: 'Trường hợp 1 · Xưởng may tối ưu 810 áo sơ mi đa cỡ', en: 'Case 1 · A factory optimises 810 shirts in several sizes' },
    subtitle:
      { vi: 'Đơn hàng gồm 4 cỡ S, M, L, XL trên khổ vải 1.500 mm. Xem quy trình từ lúc nhận tệp rập đơn hàng đến khi máy cắt tự động hạ dao — trực quan, dễ hiểu ngay cả với nhà quản lý không chuyên kỹ thuật.', en: 'The order includes 4 sizes (S, M, L, XL) on 1,500 mm wide fabric. Follow the full process from receiving the pattern order to automated cutting — visual and easy to follow for every factory leader.' },
    sampleId: '228',
    directionMode: 'free_180',
    steps: [
      {
        shortLabel: { vi: 'Nhận đơn', en: 'Order' },
        speaker: 'director',
        headline: { vi: 'Tiếp nhận đơn hàng 810 sản phẩm đa cỡ', en: 'Receiving an order for 810 garments in several sizes' },
        body: { vi: 'Phòng kế hoạch nhận đơn 245 cỡ S, 245 cỡ M, 190 cỡ L và 130 cỡ XL. Nếu giác rời từng cỡ thủ công, hiệu suất chỉ đạt khoảng 73–75%, gây lãng phí hàng trăm mét vải.', en: 'The planning room receives 245 size S, 245 size M, 190 size L and 130 size XL. Laying out each size separately by hand reaches only about 73–75% efficiency and wastes hundreds of metres of fabric.' },
        simStage: 'scan',
        tag: 'ORDER INPUT',
        cardTitle: { vi: 'THÔNG TIN ĐƠN HÀNG ĐẦU VÀO', en: 'INCOMING ORDER' },
        cardFootnote: { vi: 'Khổ vải W cố định 1.500 mm · Toàn bộ số lượng phải khớp chính xác 100%, không thừa không thiếu.', en: 'Fabric width W is fixed at 1,500 mm · Quantities must match exactly, no more and no less.' },
        metrics: [
          { label: { vi: 'Mã dữ liệu', en: 'Dataset' }, value: '228.json' },
          { label: { vi: 'Tổng đơn hàng', en: 'Order total' }, value: { vi: '810 sp', en: '810 pcs' } },
          { label: { vi: 'Phân bổ cỡ', en: 'Size split' }, value: 'S 245 · M 245 · L 190 · XL 130' },
          { label: { vi: 'Khổ vải cố định', en: 'Fixed fabric width' }, value: { vi: '1.500 mm', en: '1,500 mm' } },
          { label: { vi: 'Chi tiết / bộ', en: 'Pieces per set' }, value: { vi: '22 chi tiết', en: '22 pieces' } },
          { label: { vi: 'Mục tiêu xưởng', en: 'Factory target' }, value: { vi: '≥ 81% hiệu suất', en: '≥ 81% efficiency' } },
        ],
      },
      {
        shortLabel: { vi: 'Quét rập', en: 'Scan patterns' },
        speaker: 'cad',
        headline: { vi: 'Quét laser biên dạng rập và điểm đầu canh sợi', en: 'Laser Scanning Pattern Outlines and Grain Origin' },
        body: { vi: 'Hệ thống đọc chính xác từng đường cong cổ áo, tay áo, thân áo từ hồ sơ rập. Mỗi chi tiết được đánh dấu chấm đỏ tại điểm đầu canh sợi để bảo đảm không bao giờ bị lật ngược mặt vải.', en: 'The system reads every collar, sleeve, and body contour accurately from the pattern file. Each piece is marked with a red grain-origin dot to ensure no fabric side is ever flipped.' },
        simStage: 'scan',
        tag: { vi: 'QUÉT RẬP', en: 'PATTERN SCAN' },
        cardTitle: { vi: 'DỮ LIỆU QUÉT RẬP TỰ ĐỘNG', en: 'AUTOMATIC PATTERN SCAN' },
        cardFootnote: { vi: 'Mọi đường cong phức tạp đều giữ nguyên hình dạng tuyệt đối, sai số cho phép ≤ 0,01 mm.', en: 'Every complex outline keeps its exact shape within a 0.01 mm tolerance.' },
        metrics: [
          { label: { vi: 'Chống lật mặt vải', en: 'No flipping' }, value: { vi: 'Bật tuyệt đối', en: 'Always on' } },
          { label: { vi: 'Điểm đánh dấu đỏ', en: 'Red origin mark' }, value: { vi: 'Điểm đầu canh sợi', en: 'Grain origin' } },
          { label: { vi: 'Phân rã đề xuất', en: 'Suggested split' }, value: { vi: '3 sơ đồ / 4 bàn trải', en: '3 markers / 4 spreads' } },
          { label: { vi: 'Số lớp tối đa', en: 'Maximum layers' }, value: { vi: '100 lớp / bàn', en: '100 layers / spread' } },
          { label: { vi: 'Chiều dài bàn', en: 'Table length' }, value: { vi: '≤ 13,1 m', en: '≤ 13.1 m' } },
          { label: { vi: 'Chế độ hướng', en: 'Direction mode' }, value: { vi: 'Tự do 0° / 180°', en: 'Free 0° / 180°' } },
        ],
      },
      {
        shortLabel: { vi: 'Xoay & Xếp', en: 'Turn & fit' },
        speaker: 'engine',
        headline: { vi: 'Thử xoay 0°/180° và lồng ghép chi tiết kín khe hở', en: 'Testing 0°/180° Turns to Fit Tight Fabric Gaps' },
        body: { vi: 'Thay vì xếp thủ công rời rạc, hệ thống TesseraX liên tục thử đảo chiều 180° các chi tiết nhỏ như cổ áo, măng-séc để lồng khít vào các khoảng trống tự nhiên quanh thân áo.', en: 'Instead of manual trial and error, TesseraX continuously evaluates 180° turns of smaller parts like collars and cuffs to fit tightly into natural gaps around body panels.' },
        simStage: 'nest',
        tag: 'SPARROW-NFP V2',
        cardTitle: { vi: 'HOẠT ĐỘNG ĐỘNG CƠ GIÁC SƠ ĐỒ', en: 'LAYOUT ENGINE AT WORK' },
        cardFootnote: { vi: 'Góc xoay chỉ giới hạn 0° và 180° đúng canh sợi dệt dọc — tuyệt đối không xoay chéo làm biến dạng áo.', en: 'Only 0° and 180° are allowed, along the lengthwise grain. Pieces are never turned at a slant, which would distort the garment.' },
        metrics: [
          { label: { vi: 'Thuật toán lõi', en: 'Core algorithm' }, value: 'Exact-NFP Sparrow' },
          { label: { vi: 'Góc xoay hợp lệ', en: 'Allowed angles' }, value: { vi: '0° hoặc 180°', en: '0° or 180°' } },
          { label: { vi: 'Tối ưu lồng ghép', en: 'Overlap solver' }, value: 'Guided Local Search' },
          { label: { vi: 'Phối cỡ & bàn trải', en: 'Cut order planner' }, value: 'OR-Tools CP-SAT' },
          { label: { vi: 'Khe hở an toàn', en: 'Safety gap' }, value: { vi: '0,0025 mm', en: '0.0025 mm' } },
          { label: { vi: 'Tốc độ xử lý', en: 'Processing' }, value: { vi: 'Đa luồng C++20', en: 'Multithreaded C++20' } },
        ],
      },
      {
        shortLabel: { vi: 'So sánh PA', en: 'Compare' },
        speaker: 'cad',
        headline: { vi: 'Tự động tạo ≥ 3 phương án để chọn phương án ít vải nhất', en: 'At least 3 plans are generated, so you can pick the one using least fabric' },
        body: { vi: 'Phần mềm không ép 1 kết quả duy nhất mà xuất đồng thời nhiều phương án (2 sơ đồ ít bàn trải, 3 sơ đồ hiệu suất cao nhất, bàn cắt ngắn) kèm bảng 8 chỉ tiêu để xưởng chọn theo thực tế chuyền may.', en: 'The software does not force a single result. It produces several plans at once (2 markers with few spreads, 3 markers with the highest efficiency, a short cutting table) with a table of 8 metrics, so the factory can choose what suits its sewing lines.' },
        simStage: 'nest',
        tag: 'MULTI-PLAN',
        cardTitle: { vi: 'SO SÁNH PHƯƠNG ÁN CẮT TỐI ƯU', en: 'CUTTING PLAN COMPARISON' },
        cardFootnote: { vi: 'TesseraX Sparrow-NFP v2 đạt 87,62% hiệu suất tổng, tiết kiệm hơn 110 m vải so với giác đơn cỡ truyền thống.', en: 'TesseraX Sparrow-NFP v2 reaches 87.62% overall efficiency and saves more than 110 m of fabric compared with traditional single-size markers.' },
        metrics: [
          { label: { vi: 'PA tối ưu nhất', en: 'Best plan' }, value: { vi: '87,62% hiệu suất', en: '87.62% efficiency' } },
          { label: { vi: 'Tổng vải tiêu hao', en: 'Total fabric used' }, value: { vi: '684,39 m', en: '684.39 m' } },
          { label: { vi: 'Định mức TB', en: 'Average consumption' }, value: { vi: '0,845 m / áo', en: '0.845 m / shirt' } },
          { label: { vi: 'Số sơ đồ cần vẽ', en: 'Markers to draw' }, value: { vi: '3 sơ đồ', en: '3 markers' } },
          { label: { vi: 'Số bàn trải vải', en: 'Fabric spreads' }, value: { vi: '3 bàn trải', en: '3 spreads' } },
          { label: { vi: 'Sai lệch đơn hàng', en: 'Order difference' }, value: { vi: '0 sản phẩm', en: '0 garments' } },
        ],
      },
      {
        shortLabel: { vi: 'Cắt CNC', en: 'CNC cut' },
        speaker: 'cutter',
        headline: { vi: 'Xuất sơ đồ xuống bàn trải & đầu dao CNC tự động cắt', en: 'The marker goes to the table and the CNC knife cuts it' },
        body: { vi: 'Sau khi duyệt sơ đồ, tổ cắt trải đúng số lớp theo phiếu bàn trải. Đầu dao máy cắt CNC chạy theo đúng đường bao chuẩn từ gốc x = 0 mà không lo phạm vào chi tiết liền kề.', en: 'Once the marker is approved, the cutting team spreads the number of layers on the spread sheet. The CNC knife follows the exact outlines from x = 0 without touching neighbouring pieces.' },
        simStage: 'cut',
        tag: 'CNC CUTTER',
        cardTitle: { vi: 'THÔNG SỐ VẬN HÀNH BÀN CẮT', en: 'CUTTING TABLE SETTINGS' },
        cardFootnote: { vi: 'Chiều dài sơ đồ luôn tính từ gốc x = 0 đến điểm xa nhất bên phải, đồng bộ 100% với thước đo tại xưởng.', en: 'Marker length is always measured from x = 0 to the rightmost point, the same way as on the factory floor.' },
        metrics: [
          { label: { vi: 'Điểm gốc bàn', en: 'Table origin' }, value: { vi: 'x = 0,000 mm', en: 'x = 0.000 mm' } },
          { label: { vi: 'Biên khổ vải', en: 'Fabric edges' }, value: { vi: '0 ≤ y ≤ 1.500 mm', en: '0 ≤ y ≤ 1,500 mm' } },
          { label: { vi: 'Lớp trải bàn 1', en: 'Layers, marker 1' }, value: { vi: '100 + 20 lớp', en: '100 + 20 layers' } },
          { label: { vi: 'Tệp bàn giao', en: 'Files handed over' }, value: { vi: 'JSON + SVG + In PDF', en: 'JSON + SVG + PDF print' } },
          { label: { vi: 'Chồng lấn dao', en: 'Overlapping cuts' }, value: { vi: '0 cặp (Tuyệt đối)', en: '0 pairs' } },
          { label: { vi: 'Trạng thái máy', en: 'Machine status' }, value: { vi: 'Sẵn sàng hạ dao', en: 'Ready to cut' } },
        ],
      },
      {
        shortLabel: { vi: 'Kiểm định', en: 'Check' },
        speaker: 'engine',
        headline: { vi: 'Kiểm định độc lập 0,01 mm — Đạt chuẩn bàn giao sản xuất', en: 'Independent check at 0.01 mm: ready for production' },
        body: { vi: 'Bộ kiểm định hình học độc lập rà soát lại toàn bộ tọa độ: 0 lỗi chồng lấn, 0 lỗi tràn biên, 0 lỗi lật gương, đủ 100% chi tiết từng bộ S·M·L·XL. Sẵn sàng tải file JSON kết quả.', en: 'The independent geometry checker goes over every coordinate: no overlaps, nothing past the fabric edge, no mirrored pieces, and every S·M·L·XL set complete. The JSON result is ready to download.' },
        simStage: 'verify',
        tag: 'VERIFIED PASS',
        cardTitle: { vi: 'BIÊN BẢN KIỂM ĐỊNH CHẤT LƯỢNG', en: 'QUALITY CHECK REPORT' },
        cardFootnote: { vi: 'Bạn có thể nhấn "Mở thật trong Studio" để tự tay kéo di chuyển chi tiết, khóa mảnh và tải file JSON thật.', en: 'Choose "Open in Studio" to drag pieces, lock them and download the real JSON file yourself.' },
        metrics: [
          { label: { vi: 'Trạng thái', en: 'Status' }, value: { vi: '✓ HỢP LỆ 100%', en: '✓ 100% VALID' } },
          { label: { vi: 'Chồng lấn', en: 'Overlaps' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Tràn biên vải', en: 'Past the fabric edge' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Lật gương / sai góc', en: 'Mirrored / wrong angle' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Đủ số lượng đơn', en: 'Order complete' }, value: { vi: '810 / 810 sp', en: '810 / 810 pcs' } },
          { label: { vi: 'Độ chính xác', en: 'Precision' }, value: { vi: '± 0,01 mm', en: '± 0.01 mm' } },
        ],
      },
    ],
  },
  {
    id: 'ppj-oneway',
    badge: { vi: 'TRƯỜNG HỢP 2 · VẢI KẺ SỌC / 1 CHIỀU', en: 'CASE 2 · STRIPED / ONE-WAY FABRIC' },
    title: { vi: 'Trường hợp 2 · Vải tuyết / họa tiết bắt buộc giác 1 chiều', en: 'Case 2 · Napped or patterned fabric that must run one way' },
    subtitle:
      { vi: 'Với vải nhung, denim wash hoặc vải có hoa văn hướng lên trên, xoay ngược 180° sẽ làm áo bị lệch màu ánh sáng. Xem TesseraX kiểm soát nghiêm ngặt chế độ ALL_ONE_WAY.', en: 'On velvet, washed denim or fabric with an upward pattern, a 180° turn makes the garment catch the light differently. See how TesseraX strictly controls the ALL_ONE_WAY mode.' },
    sampleId: 'PPJ-QJM-002-100CT',
    directionMode: 'one_way_all',
    steps: [
      {
        shortLabel: { vi: 'Yêu cầu vải', en: 'Fabric rules' },
        speaker: 'director',
        headline: { vi: 'Đơn hàng 965 sản phẩm PPJ trên chất liệu có hướng tuyết vải', en: 'A PPJ order of 965 garments on fabric with a nap direction' },
        body: { vi: 'Khách hàng xuất khẩu yêu cầu mọi chi tiết thân trước, thân sau và tay áo phải cùng chiều canh sợi 0° để khi lên ánh đèn cửa hàng không bị lệch sắc độ.', en: 'The export customer requires every front, back and sleeve to run the same way along the grain at 0°, so the shade stays even under shop lighting.' },
        simStage: 'scan',
        tag: 'PPJ ORDER',
        cardTitle: { vi: 'YÊU CẦU KỸ THUẬT CHẤT LIỆU', en: 'FABRIC REQUIREMENTS' },
        cardFootnote: { vi: 'Mã hàng PPJ-QJM-002-100CT gồm 965 sản phẩm đa cỡ khổ vải 1.500 mm.', en: 'Style PPJ-QJM-002-100CT: 965 garments in several sizes on fabric 1,500 mm wide.' },
        metrics: [
          { label: { vi: 'Mã hàng PPJ', en: 'PPJ style' }, value: 'PPJ-QJM-002-100CT' },
          { label: { vi: 'Tổng đơn hàng', en: 'Order total' }, value: { vi: '965 sản phẩm', en: '965 garments' } },
          { label: { vi: 'Khổ vải W', en: 'Fabric width W' }, value: { vi: '1.500 mm', en: '1,500 mm' } },
          { label: { vi: 'Chế độ khóa', en: 'Locked mode' }, value: { vi: 'Tất cả 1 chiều (0°)', en: 'All one way (0°)' } },
          { label: { vi: 'Cấm xoay 180°', en: 'No 180° turns' }, value: { vi: 'Kích hoạt', en: 'On' } },
          { label: { vi: 'Tiêu chuẩn', en: 'Standard' }, value: { vi: 'Xuất khẩu ESG', en: 'ESG export' } },
        ],
      },
      {
        shortLabel: { vi: 'Khóa hướng', en: 'Lock direction' },
        speaker: 'cad',
        headline: { vi: 'Kích hoạt chế độ "Tất cả 1 chiều" chỉ với 1 chạm', en: 'One tap turns on "All one way"' },
        body: { vi: 'Kỹ sư rập chọn chế độ ALL_ONE_WAY. Toàn bộ các chi tiết giữ nguyên góc 0° gốc — nút xoay 180° trên CAD cũng tự động khóa để tránh thao tác nhầm.', en: 'The pattern engineer selects ALL_ONE_WAY. Every piece stays at its original 0°, and the 180° button in the CAD view is locked to prevent mistakes.' },
        simStage: 'scan',
        tag: 'ONE-WAY LOCK',
        cardTitle: { vi: 'THIẾT LẬP RÀNG BUỘC CHIỀU HƯỚNG', en: 'DIRECTION SETTINGS' },
        cardFootnote: { vi: 'Ngoài ALL_ONE_WAY, TesseraX còn hỗ trợ "Mỗi bộ 1 chiều" (SET_ONE_WAY) cho phép nguyên bộ xoay cùng nhau.', en: 'Besides ALL_ONE_WAY, TesseraX also supports "One way per set" (SET_ONE_WAY), where a whole set turns together.' },
        metrics: [
          { label: { vi: 'Góc cho phép', en: 'Allowed angle' }, value: { vi: 'Chỉ 0°', en: '0° only' } },
          { label: { vi: 'Bảo vệ thao tác', en: 'Mistake protection' }, value: { vi: 'Khóa nút 180°', en: '180° button locked' } },
          { label: { vi: 'Cảnh báo sai hướng', en: 'Wrong-way warning' }, value: { vi: 'Kiểm tra tự động', en: 'Automatic check' } },
          { label: { vi: 'Chống lật gương', en: 'No mirroring' }, value: { vi: 'Tuyệt đối', en: 'Always' } },
          { label: { vi: 'Số phương án', en: 'Plans' }, value: { vi: '≥ 3 phương án', en: '≥ 3 plans' } },
          { label: { vi: 'Hiệu suất tối ưu', en: 'Optimal efficiency' }, value: { vi: '88,74% (Tự do)', en: '88.74% (Free)' } },
        ],
      },
      {
        shortLabel: { vi: 'Giác 1 chiều', en: 'One-way layout' },
        speaker: 'engine',
        headline: { vi: 'Sắp xếp khít tuyệt đối mà không cần đảo chiều rập', en: 'A tight fit without turning any pattern' },
        body: { vi: 'Dù không được xoay 180°, động cơ vẫn khai thác tối đa đường cong tự nhiên giữa các cỡ S–XL để lồng chi tiết nhỏ vào khe hở của chi tiết lớn.', en: 'Even without 180° turns, the engine uses the natural curves of sizes S–XL to slot small pieces into the gaps between large ones.' },
        simStage: 'nest',
        tag: 'NESTING 0°',
        cardTitle: { vi: 'TIẾN TRÌNH GIÁC SƠ ĐỒ 1 CHIỀU', en: 'ONE-WAY LAYOUT PROGRESS' },
        cardFootnote: { vi: 'Mọi mảnh đều giữ đúng hướng chấm đỏ vertices[0] đồng nhất toàn bàn vải.', en: 'Every piece keeps its red vertices[0] dot on the same side across the whole table.' },
        metrics: [
          { label: { vi: 'Góc thực tế', en: 'Actual angle' }, value: { vi: '100% ở 0°', en: '100% at 0°' } },
          { label: { vi: 'Số mảnh sai hướng', en: 'Wrong-way pieces' }, value: { vi: '0 mảnh', en: '0 pieces' } },
          { label: { vi: 'Khớp khe hẹp', en: 'Narrow gap fitting' }, value: 'Exact-NFP + GLS' },
          { label: { vi: 'Khe hở nhỏ nhất', en: 'Smallest gap' }, value: { vi: '≥ 0,0025 mm', en: '≥ 0.0025 mm' } },
          { label: { vi: 'Trải vải tối ưu', en: 'Spreading' }, value: { vi: '3 bàn trải chính', en: '3 main spreads' } },
          { label: { vi: 'Cân bằng khổ', en: 'Width use' }, value: { vi: 'Sát biên 1.500 mm', en: 'Up to the 1,500 mm edge' } },
        ],
      },
      {
        shortLabel: { vi: 'Cắt chuẩn', en: 'Clean cut' },
        speaker: 'cutter',
        headline: { vi: 'Hạ dao cắt CNC — đồng bộ sắc độ vải 100%', en: 'The CNC knife cuts, and the shade stays the same throughout' },
        body: { vi: 'Mọi chi tiết sau khi cắt ra đều thẳng tắp theo đúng một chiều ánh tuyết vải, loại bỏ hoàn toàn hàng lỗi lệch màu phải may lại.', en: 'Every cut piece follows the same nap direction, so no garment has to be sewn again because of a shade mismatch.' },
        simStage: 'cut',
        tag: 'ZERO DEFECT',
        cardTitle: { vi: 'KIỂM SOÁT CHẤT LƯỢNG PHÒNG CẮT', en: 'CUTTING ROOM QUALITY CONTROL' },
        cardFootnote: { vi: 'Giảm tỷ lệ phế phẩm do cắt ngược chiều xuống 0%.', en: 'Rejects caused by pieces cut the wrong way drop to 0%.' },
        metrics: [
          { label: { vi: 'Lỗi ngược tuyết vải', en: 'Reversed nap defects' }, value: { vi: '0 sản phẩm', en: '0 garments' } },
          { label: { vi: 'Chồng lấn đường cắt', en: 'Overlapping cut lines' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Độ khớp rập', en: 'Pattern match' }, value: { vi: '100% đúng cỡ', en: '100% correct size' } },
          { label: { vi: 'Bàn cắt chuẩn', en: 'Table reference' }, value: 'x = 0 → L_max' },
          { label: { vi: 'Xuất file CAD', en: 'CAD export' }, value: 'SVG + JSON' },
          { label: { vi: 'Báo cáo in', en: 'Printed report' }, value: { vi: 'Sẵn sàng in A4', en: 'Ready for A4' } },
        ],
      },
      {
        shortLabel: { vi: 'Kiểm định', en: 'Check' },
        speaker: 'engine',
        headline: { vi: 'Xác thực 0 lỗi hướng & 0 lỗi hình học', en: 'No direction errors and no geometry errors' },
        body: { vi: 'Bộ kiểm định xác nhận từng chi tiết trên mọi sơ đồ đều đạt 0° tuyệt đối và khớp đủ 965 sản phẩm của đơn hàng PPJ.', en: 'The checker confirms that every piece on every marker is at exactly 0° and that all 965 garments of the PPJ order are covered.' },
        simStage: 'verify',
        tag: 'PASS 0.01MM',
        cardTitle: { vi: 'KẾT QUẢ KIỂM ĐỊNH ĐỘC LẬP', en: 'INDEPENDENT CHECK RESULT' },
        cardFootnote: { vi: 'Sẵn sàng mở ngay mã hàng PPJ-QJM-002-100CT.json trong Studio để trải nghiệm trực tiếp.', en: 'Open PPJ-QJM-002-100CT.json in the Studio to try it yourself.' },
        metrics: [
          { label: { vi: 'Kiểm tra hướng', en: 'Direction check' }, value: { vi: '✓ ĐẠT 100%', en: '✓ 100% PASS' } },
          { label: { vi: 'Kiểm tra số lượng', en: 'Quantity check' }, value: { vi: '965 / 965 sp', en: '965 / 965 pcs' } },
          { label: { vi: 'Chồng lấn', en: 'Overlaps' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Tràn biên W', en: 'Past width W' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Dung sai', en: 'Tolerance' }, value: { vi: '0,01 mm', en: '0.01 mm' } },
          { label: { vi: 'Bàn giao', en: 'Handover' }, value: { vi: 'Hợp lệ', en: 'Valid' } },
        ],
      },
      {
        shortLabel: { vi: 'Hoàn tất', en: 'Done' },
        speaker: 'director',
        headline: { vi: 'Sẵn sàng chuyển xuống chuyền may xuất khẩu', en: 'Ready for the export sewing line' },
        body: { vi: 'Ban lãnh đạo nắm ngay tổng mét vải cần xuất kho và định mức từng cỡ chỉ trong vài giây thay vì chờ hàng giờ vẽ sơ đồ thủ công.', en: 'Management sees the total fabric to release and the consumption per size in seconds, instead of waiting hours for hand-drawn markers.' },
        simStage: 'verify',
        tag: 'READY',
        cardTitle: { vi: 'HIỆU QUẢ DOANH NGHIỆP', en: 'BUSINESS RESULTS' },
        cardFootnote: { vi: 'Nhấn "Mở thật trong Studio" để chạy thực tế với chính file PPJ-QJM-002-100CT.json.', en: 'Choose "Open in Studio" to run it for real with the PPJ-QJM-002-100CT.json file.' },
        metrics: [
          { label: { vi: 'Thời gian lập KH', en: 'Planning time' }, value: { vi: 'Vài giây', en: 'Seconds' } },
          { label: { vi: 'Minh bạch định mức', en: 'Clear consumption' }, value: { vi: '8 chỉ tiêu', en: '8 metrics' } },
          { label: { vi: 'Lưu trữ chuẩn', en: 'Storage format' }, value: { vi: 'JSON chuẩn hóa', en: 'Standard JSON' } },
          { label: { vi: 'Hỗ trợ AI Tessy', en: 'Tessy AI help' }, value: { vi: 'Trực tuyến 24/7', en: 'Online 24/7' } },
          { label: { vi: 'Đa nền tảng', en: 'Platforms' }, value: 'Web & Desktop' },
          { label: { vi: 'Bảo mật rập', en: 'Pattern security' }, value: { vi: 'Cô lập hoàn toàn', en: 'Fully isolated' } },
        ],
      },
    ],
  },
  {
    id: 'human-in-loop',
    badge: { vi: 'TRƯỜNG HỢP 3 · KỸ SƯ KHÓA & GIÁC LẠI', en: 'CASE 3 · ENGINEER LOCKS & RE-NESTS' },
    title: { vi: 'Trường hợp 3 · Kỹ sư rập chỉnh tay, khóa chi tiết & giác lại', en: 'Case 3 · A pattern engineer adjusts by hand, locks a piece and re-nests' },
    subtitle:
      { vi: 'Máy móc tối ưu toán học, nhưng kỹ sư rập mới hiểu lỗi biên vải thực tế. Xem cách kỹ sư kéo giữ vị trí một chi tiết quan trọng rồi để TesseraX tự giác lại toàn bộ phần còn lại.', en: 'The machine handles the maths, but the pattern engineer knows the real flaws near the fabric edge. See how the engineer fixes one important piece in place and lets TesseraX arrange all the others again.' },
    sampleId: 'dev3-105-pcs',
    directionMode: 'free_180',
    steps: [
      {
        shortLabel: { vi: 'Nạp sơ đồ', en: 'Load marker' },
        speaker: 'cad',
        headline: { vi: 'Mở đơn hàng 105 sản phẩm trên bàn cắt nhanh (dev3-105-pcs)', en: 'Opening a quick order of 105 garments (dev3-105-pcs)' },
        body: { vi: 'Đơn hàng 105 sản phẩm cỡ M với hiệu suất thuật toán TesseraX đạt kỷ lục 95,15% — gần sát giới hạn vật lý của mảnh vải.', en: 'An order of 105 size M garments, where the TesseraX solver reaches a record 95.15% efficiency, close to the physical limit of the fabric.' },
        simStage: 'scan',
        tag: '95.15% RECORD',
        cardTitle: { vi: 'THÔNG SỐ BỘ DỮ LIỆU DEV3-105', en: 'DEV3-105 DATASET' },
        cardFootnote: { vi: 'Đơn hàng tinh gọn, lý tưởng để trình diễn thao tác chỉnh tay CAD & khóa vị trí tức thì.', en: 'A small order, ideal for showing manual CAD edits and instant locking.' },
        metrics: [
          { label: { vi: 'Mã dữ liệu', en: 'Dataset' }, value: 'dev3-105-pcs.json' },
          { label: { vi: 'Số lượng', en: 'Quantity' }, value: { vi: '105 sp (Cỡ M)', en: '105 pcs (size M)' } },
          { label: { vi: 'Hiệu suất tối ưu', en: 'Optimal efficiency' }, value: { vi: '95,15%', en: '95.15%' } },
          { label: { vi: 'Tổng vải dùng', en: 'Fabric used' }, value: { vi: '39,41 m', en: '39.41 m' } },
          { label: { vi: 'Vải thừa', en: 'Wasted fabric' }, value: { vi: 'Chỉ 1,91 m', en: 'Only 1.91 m' } },
          { label: { vi: 'Số sơ đồ', en: 'Markers' }, value: { vi: '1 sơ đồ duy nhất', en: 'Just 1 marker' } },
        ],
      },
      {
        shortLabel: { vi: 'Khóa mảnh', en: 'Lock a piece' },
        speaker: 'cad',
        headline: { vi: 'Kỹ sư kéo chi tiết tránh lỗi vải & nhấn Khóa (Lock)', en: 'The engineer drags a piece away from a fabric flaw and locks it' },
        body: { vi: 'Trên bản vẽ CAD tương tác, kỹ sư chọn chi tiết cần cố định, kéo sang vị trí an toàn (có nam châm tự hút sát biên 20 mm) rồi nhấn biểu tượng Khóa. Chi tiết bị khóa sẽ hiển thị viền đứt nét nổi bật.', en: 'In the interactive CAD drawing, the engineer selects the piece, drags it to a safe place (it snaps to edges within 20 mm) and presses the lock icon. A locked piece is shown with a clear dashed outline.' },
        simStage: 'nest',
        tag: 'HUMAN-IN-LOOP',
        cardTitle: { vi: 'THAO TÁC CHỈNH TAY TRÊN CAD VIEWER', en: 'MANUAL EDITS IN THE CAD VIEWER' },
        cardFootnote: { vi: 'Mọi chỉnh sửa đều có Undo (Ctrl+Z) và chế độ Dark Blueprint nhìn cực rõ trên máy chiếu.', en: 'Every edit can be undone (Ctrl+Z), and the Dark Blueprint view reads clearly on a projector.' },
        metrics: [
          { label: { vi: 'Kéo thả mượt', en: 'Smooth dragging' }, value: '60fps + Snap 20mm' },
          { label: { vi: 'Khóa vị trí', en: 'Lock position' }, value: 'Lock / Unlock' },
          { label: { vi: 'Hoàn tác nhanh', en: 'Quick undo' }, value: 'Ctrl + Z' },
          { label: { vi: 'Chế độ nhìn', en: 'View mode' }, value: { vi: 'Sáng / Blueprint', en: 'Light / Blueprint' } },
          { label: { vi: 'Phóng to bản vẽ', en: 'Zooming in' }, value: { vi: 'Minimap tự hiện', en: 'Minimap appears' } },
          { label: { vi: 'Lọc theo bộ', en: 'Filter by set' }, value: 'Isolate Set' },
        ],
      },
      {
        shortLabel: { vi: 'Giác phần còn lại', en: 'Re-nest the rest' },
        speaker: 'engine',
        headline: { vi: 'Gọi API /api/renest-locked — Giác lại phần chưa khóa', en: 'Calling /api/renest-locked to arrange the unlocked pieces again' },
        body: { vi: 'TesseraX giữ nguyên tuyệt đối tọa độ các chi tiết kỹ sư đã khóa (dung sai 0,02 mm), sau đó tự động sắp xếp lại toàn bộ các mảnh còn lại xung quanh sao cho gọn nhất.', en: 'TesseraX keeps the exact position of the pieces the engineer locked (tolerance 0.02 mm), then arranges all the others around them as compactly as possible.' },
        simStage: 'nest',
        tag: 'RENEST LOCKED',
        cardTitle: { vi: 'KẾT HỢP NGƯỜI & THUẬT TOÁN', en: 'PEOPLE AND ALGORITHM TOGETHER' },
        cardFootnote: { vi: 'Không bao giờ ghi đè quyết định của kỹ sư rập — thuật toán thích nghi quanh phần đã khóa.', en: 'The engineer’s decision is never overwritten. The algorithm works around the locked pieces.' },
        metrics: [
          { label: { vi: 'API xử lý', en: 'API used' }, value: 'POST /api/renest-locked' },
          { label: { vi: 'Giữ mảnh khóa', en: 'Locked pieces' }, value: { vi: 'Cố định 100%', en: 'Stay in place' } },
          { label: { vi: 'Tự xếp phần dư', en: 'Other pieces' }, value: { vi: 'Tối ưu chiều dài L', en: 'Shortest length L' } },
          { label: { vi: 'Chống va chạm', en: 'Collisions' }, value: { vi: 'Tránh mảnh khóa', en: 'Avoids locked pieces' } },
          { label: { vi: 'Cập nhật tức thì', en: 'Instant update' }, value: { vi: '8 chỉ tiêu tự tính', en: '8 metrics recalculated' } },
          { label: { vi: 'Kiểm định lại', en: 'Checked again' }, value: { vi: 'Tự động sau mỗi lần kéo', en: 'After every drag' } },
        ],
      },
      {
        shortLabel: { vi: 'Cắt thử', en: 'Trial cut' },
        speaker: 'cutter',
        headline: { vi: 'Chạy mô phỏng đầu dao CNC kiểm tra đường cắt cuối', en: 'Simulating the CNC knife to check the final cut path' },
        body: { vi: 'Trước khi gửi lệnh xuống máy cắt thật, tổ trưởng xem trước mô phỏng đầu dao chạy qua toàn bộ sơ đồ để chắc chắn không có điểm thắt cổ chai.', en: 'Before sending the job to the real cutter, the team lead watches the simulated knife run through the whole marker to make sure there are no bottlenecks.' },
        simStage: 'cut',
        tag: 'DRY RUN CNC',
        cardTitle: { vi: 'KIỂM TRA ĐƯỜNG DAO TRƯỚC KHI CẮT', en: 'KNIFE PATH CHECK BEFORE CUTTING' },
        cardFootnote: { vi: 'Tiết kiệm thời gian chạy thử trên máy cắt thật tại phân xưởng.', en: 'Saves trial time on the real cutter in the workshop.' },
        metrics: [
          { label: { vi: 'Độ chính xác', en: 'Precision' }, value: { vi: '0,01 mm', en: '0.01 mm' } },
          { label: { vi: 'Khe hở thực tế', en: 'Actual gap' }, value: { vi: '0,0025 mm', en: '0.0025 mm' } },
          { label: { vi: 'Đường cắt gọn', en: 'Cut line' }, value: { vi: 'Sát biên rập', en: 'Along the pattern edge' } },
          { label: { vi: 'Trạng thái', en: 'Status' }, value: { vi: 'Không va chạm', en: 'No collisions' } },
          { label: { vi: 'Xuất SVG', en: 'SVG export' }, value: { vi: '1 chạm tải ngay', en: 'One tap to download' } },
          { label: { vi: 'Xuất JSON', en: 'JSON export' }, value: { vi: 'Chuẩn {markers, placements}', en: '{markers, placements} format' } },
        ],
      },
      {
        shortLabel: { vi: 'Kiểm định', en: 'Check' },
        speaker: 'engine',
        headline: { vi: 'Kiểm định 0 lỗi sau chỉnh tay — Sẵn sàng xuất xưởng', en: 'No errors after the manual edits: ready to release' },
        body: { vi: 'Mọi chỉnh sửa thủ công đều được kiểm tra lại toàn diện trước khi cho phép tải file kết quả chính thức.', en: 'Every manual edit is fully checked again before the final result file can be downloaded.' },
        simStage: 'verify',
        tag: 'VERIFIED',
        cardTitle: { vi: 'KẾT QUẢ KIỂM ĐỊNH SAU CHỈNH TAY', en: 'CHECK AFTER MANUAL EDITS' },
        cardFootnote: { vi: 'Đạt chuẩn 8/8 tiêu chí sản xuất và xuất file JSON trực tiếp.', en: 'Meets all 8 production criteria and exports the JSON file directly.' },
        metrics: [
          { label: { vi: 'Tiêu chí đạt', en: 'Criteria met' }, value: { vi: '8 / 8 tiêu chuẩn', en: '8 / 8 criteria' } },
          { label: { vi: 'Chồng lấn', en: 'Overlaps' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Tràn khổ vải', en: 'Past the fabric width' }, value: { vi: '0 lỗi', en: '0 errors' } },
          { label: { vi: 'Đủ chi tiết', en: 'Pieces complete' }, value: '100%' },
          { label: { vi: 'Định dạng JSON', en: 'JSON format' }, value: { vi: 'Hợp lệ', en: 'Valid' } },
          { label: { vi: 'Hiệu suất', en: 'Efficiency' }, value: { vi: '95,15%', en: '95.15%' } },
        ],
      },
      {
        shortLabel: { vi: 'Trải nghiệm', en: 'Try it' },
        speaker: 'director',
        headline: { vi: 'Thử tự tay kéo, khóa & cắt trên chính sơ đồ này!', en: 'Drag, lock and cut on this very marker yourself!' },
        body: { vi: 'Bấm "Mở thật trong Studio" để chuyển thẳng sang bản vẽ CAD và tự tay trải nghiệm kéo thả, xoay 180°, khóa chi tiết và xuất JSON.', en: 'Choose "Open in Studio" to go to the CAD drawing and try dragging, turning 180°, locking pieces and exporting JSON.' },
        simStage: 'verify',
        tag: 'TRY IT LIVE',
        cardTitle: { vi: 'SẴN SÀNG TRẢI NGHIỆM THẬT', en: 'READY TO TRY FOR REAL' },
        cardFootnote: { vi: 'Ngoài 11 bộ vòng chung kết, bạn còn có thể mở bất kỳ bộ nào trong kho 1.000 bộ dữ liệu vòng loại!', en: 'Besides the 11 final-round datasets, you can open any of the 1,000 qualifying-round datasets.' },
        metrics: [
          { label: { vi: 'Kho vòng chung kết', en: 'Final-round library' }, value: { vi: '11 bộ (89,34% chung)', en: '11 sets (89.34% global)' } },
          { label: { vi: 'Kho vòng loại', en: 'Qualifying library' }, value: { vi: '1.000 bộ (000–999)', en: '1,000 sets (000–999)' } },
          { label: { vi: 'Upload JSON riêng', en: 'Your own JSON' }, value: { vi: 'Hỗ trợ kéo thả', en: 'Drag and drop' } },
          { label: { vi: 'Âm thanh máy cắt', en: 'Cutter sound' }, value: { vi: 'Đồng bộ Web Audio', en: 'Synced Web Audio' } },
          { label: { vi: 'Giao diện', en: 'Theme' }, value: { vi: 'Sáng & Tối (Dark)', en: 'Light & dark' } },
          { label: { vi: 'Trợ lý Tessy', en: 'Tessy assistant' }, value: { vi: 'Giải đáp mọi lúc', en: 'Answers any time' } },
        ],
      },
    ],
  },
];

/** Editorial monochrome line-art character portraits (Open Peeps inspired, clean offline SVG) */
const PersonaAvatar: React.FC<{ id: PersonaId; size?: number }> = ({ id, size = 44 }) => {
  if (id === 'director') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect width="48" height="48" rx="14" fill="var(--surface-2)" />
        <path d="M12 44 C13 35, 35 35, 36 44" stroke="var(--ink)" strokeWidth="2.2" fill="var(--card-solid)" />
        <path d="M21 36 L24 41 L27 36" stroke="var(--ink)" strokeWidth="1.8" />
        <circle cx="24" cy="21" r="9.5" fill="var(--card-solid)" stroke="var(--ink)" strokeWidth="2.2" />
        <path d="M15 18 C16 11, 32 10, 33 17 C29 14, 19 14, 15 18 Z" fill="var(--ink)" />
        <rect x="17.5" y="19.5" width="5.2" height="3.6" rx="1.4" stroke="var(--ink)" strokeWidth="1.6" />
        <rect x="25.3" y="19.5" width="5.2" height="3.6" rx="1.4" stroke="var(--ink)" strokeWidth="1.6" />
        <path d="M22.7 21.2 L25.3 21.2" stroke="var(--ink)" strokeWidth="1.5" />
        <path d="M21.5 26.2 Q24 28 26.5 26.2" stroke="var(--ink)" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'cad') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect width="48" height="48" rx="14" fill="var(--surface-2)" />
        <path d="M12 44 C13 35, 35 35, 36 44" stroke="var(--ink)" strokeWidth="2.2" fill="var(--card-solid)" />
        <path d="M13 24 C12 12, 36 12, 35 24 L36 31 C33 30, 32 28, 32 24 C32 15, 16 15, 16 24 C16 28, 15 30, 12 31 Z" fill="var(--ink)" />
        <circle cx="24" cy="22" r="8.8" fill="var(--card-solid)" stroke="var(--ink)" strokeWidth="2.2" />
        <path d="M15.5 19 C19 14, 29 14, 32.5 19" stroke="var(--ink)" strokeWidth="2.4" fill="var(--ink)" />
        <circle cx="20.8" cy="22" r="1.3" fill="var(--ink)" />
        <circle cx="27.2" cy="22" r="1.3" fill="var(--ink)" />
        <path d="M21.8 26.4 Q24 28.2 26.2 26.4" stroke="var(--ink)" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'cutter') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <rect width="48" height="48" rx="14" fill="var(--surface-2)" />
        <path d="M11 44 C13 35, 35 35, 37 44" stroke="var(--ink)" strokeWidth="2.2" fill="var(--card-solid)" />
        <circle cx="24" cy="22" r="9.2" fill="var(--card-solid)" stroke="var(--ink)" strokeWidth="2.2" />
        <path d="M14 18 C15 11, 33 11, 34 18 Z" fill="var(--ink)" />
        <path d="M13 18 L37 17" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="20.8" cy="22.5" r="1.35" fill="var(--ink)" />
        <circle cx="27.2" cy="22.5" r="1.35" fill="var(--ink)" />
        <path d="M21.5 27 Q24 28.5 26.8 26.8" stroke="var(--ink)" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  // TesseraX Engine mascot icon
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#1b3c6e" />
      <rect x="6" y="6" width="36" height="36" rx="10" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeDasharray="3 3" />
      <path d="M14 17 H34 M24 17 V33" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M15 24 L19 28 M19 24 L15 28" stroke="#93c5fd" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M29 24 L33 28 M33 24 L29 28" stroke="#f87171" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
};

interface InteractiveDemoShowcaseProps {
  lang: Lang;
  dataset: InputDataset | null;
  marker: MarkerSummary | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenScenarioInStudio: (sampleId: string, mode: DirectionMode) => void;
  onExitDemo: () => void;
}

export const InteractiveDemoShowcase: React.FC<InteractiveDemoShowcaseProps> = ({
  lang,
  dataset,
  marker,
  soundEnabled,
  onToggleSound,
  onOpenScenarioInStudio,
  onExitDemo,
}) => {
  const L = pick(lang);
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [phase, setPhase] = useState<'intro' | 'playing'>('intro');
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [demoDataset, setDemoDataset] = useState<InputDataset | null>(dataset);
  const showcaseRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(!document.hidden);

  const scenario = SCENARIOS[scenarioIdx];
  const step = scenario.steps[stepIdx];

  useEffect(() => {
    const section = showcaseRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.08 });
    const onVisibility = () => setPageVisible(!document.hidden);
    observer.observe(section);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Fetch the scenario's real sample JSON so the live canvas renders that scenario's true polygons
  useEffect(() => {
    let active = true;
    fetch(`/samples/${scenario.sampleId}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        if (active && raw) setDemoDataset(raw as InputDataset);
      })
      .catch(() => {
        if (active && dataset) setDemoDataset(dataset);
      });
    return () => {
      active = false;
    };
  }, [scenario.sampleId, dataset]);

  // Auto-advance timer when in "Xem tự động" mode
  useEffect(() => {
    if (phase !== 'playing' || !autoPlay || !inView || !pageVisible) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev < scenario.steps.length - 1) {
          soundEngine.playStep();
          return prev + 1;
        }
        setAutoPlay(false);
        return prev;
      });
    }, 5200);
    return () => window.clearInterval(timer);
  }, [phase, autoPlay, inView, pageVisible, scenario.steps.length]);

  const startScenario = (isAuto: boolean) => {
    soundEngine.unlock();
    soundEngine.playScan();
    setStepIdx(0);
    setAutoPlay(isAuto);
    setPhase('playing');
  };

  const simConstraints: PlanConstraints = {
    maxLayers: null,
    maxSetsPerMarker: null,
    maxMarkerLengthMm: null,
    directionMode: scenario.directionMode,
    pieceRotOverrides: {},
  };

  const speakerInfo = PERSONAS[step.speaker];

  return (
    <section ref={showcaseRef} className="demo-showcase-wrap" aria-label={L('Trải nghiệm tình huống thực tế TesseraX', 'TesseraX factory scenarios')}>
      {/* Scenario Switcher Strip */}
      <div className="demo-scenario-tabs">
        {SCENARIOS.map((sc, i) => (
          <button
            key={sc.id}
            type="button"
            className={`demo-scenario-tab ${i === scenarioIdx ? 'active' : ''}`}
            onClick={() => {
              soundEngine.playStep();
              setScenarioIdx(i);
              setStepIdx(0);
              setPhase('intro');
            }}
          >
            <span className="demo-tab-num">0{i + 1}</span>
            <span>{say(lang, sc.title).replace(/^.*? · /, '')}</span>
          </button>
        ))}
      </div>

      {phase === 'intro' ? (
        /* === INNATE-STYLE SCENARIO INTRO CARD === */
        <div className="demo-intro-card" key={scenarioIdx}>
          <div className="demo-intro-top">
            <span className="demo-pill-badge">
              <span className="demo-pill-dot" />
              {say(lang, scenario.badge)}
            </span>
            <button
              type="button"
              className="demo-close-circle"
              onClick={onExitDemo}
              aria-label={L('Quay lại danh sách demo', 'Back to the demo list')}
            >
              ×
            </button>
          </div>

          <h1 className="demo-intro-title">{say(lang, scenario.title)}</h1>
          <p className="demo-intro-sub">{say(lang, scenario.subtitle)}</p>

          <div className="demo-persona-grid">
            {(['director', 'cad', 'cutter', 'engine'] as PersonaId[]).map((pid) => (
              <div key={pid} className="demo-persona-item">
                <PersonaAvatar id={pid} size={46} />
                <div>
                  <div className="demo-persona-name">{say(lang, PERSONAS[pid].name)}</div>
                  <div className="demo-persona-role">{say(lang, PERSONAS[pid].role)}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="demo-intro-actions">
            <button
              type="button"
              className="btn-demo-emerald"
              onClick={() => startScenario(true)}
            >
              {lang === 'vi' ? 'Xem tự động' : 'Watch automatically'}
            </button>
            <button
              type="button"
              className="btn-demo-outline"
              onClick={() => startScenario(false)}
            >
              {lang === 'vi' ? 'Tự bấm từng bước' : 'Step through manually'}
            </button>
            <button
              type="button"
              className="btn-demo-outline"
              onClick={() => onOpenScenarioInStudio(scenario.sampleId, scenario.directionMode)}
            >
              {lang === 'vi' ? 'Mở thẳng file này trong Studio →' : 'Open file in Studio →'}
            </button>
          </div>

          <div className="demo-intro-footnote">
            {lang === 'vi'
              ? 'Nhân vật mô phỏng quy trình thực tế tại nhà máy dệt may; số liệu hiệu suất và rập đa giác lấy trực tiếp từ bộ dữ liệu thật.'
              : 'Factory personas illustrate the real garment cutting workflow; polygon geometry and efficiency come directly from real datasets.'}
          </div>
        </div>
      ) : (
        /* === INNATE-STYLE SPLIT-SCREEN STORYBOARD STAGE === */
        <div className="demo-stage-grid">
          {/* Left: Live Machine Cutting Table Visual */}
          <div className="demo-stage-left">
            <div className="demo-machine-bezel">
              <div className="demo-bezel-top">
                <span className="demo-bezel-time">{L('Máy cắt TesseraX', 'TesseraX machine')}</span>
                <span className="demo-bezel-pill">{`${scenario.sampleId}.json`}</span>
              </div>
              {demoDataset ? (
                <LiveNestingSimulator
                  lang={lang}
                  dataset={demoDataset}
                  datasetName={`${scenario.sampleId}.json`}
                  marker={scenario.sampleId === '228' || scenario.sampleId === 'dev3-105-pcs' ? marker : null}
                  constraints={simConstraints}
                  solving={false}
                  soundEnabled={soundEnabled}
                  onToggleSound={onToggleSound}
                  compact
                  forcedStage={step.simStage}
                  stageHeadline={`${say(lang, step.shortLabel)} · ${say(lang, step.tag)}`}
                />
              ) : (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-2)' }}>
                  {L('Đang nạp mô phỏng bàn cắt…', 'Loading the cutting table…')}
                </div>
              )}
              <div className="demo-bezel-footer">
                <span>
                  {lang === 'vi'
                    ? 'Mô phỏng chạy trực tiếp trên hình học thật · Chấm đỏ là vertices[0]'
                    : 'Live simulation on real polygon geometry · Red dot marks vertices[0]'}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onOpenScenarioInStudio(scenario.sampleId, scenario.directionMode)}
                >
                  {lang === 'vi' ? 'Mở thật trong Studio →' : 'Open in Studio →'}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Storyboard Card (exact Innate aesthetic) */}
          <div className="demo-story-card">
            <div className="demo-story-header">
              <div className="demo-avatar-strip">
                {(['director', 'cad', 'cutter', 'engine'] as PersonaId[]).map((pid) => (
                  <div
                    key={pid}
                    className={`demo-avatar-chip ${step.speaker === pid ? 'is-speaking' : ''}`}
                    title={`${say(lang, PERSONAS[pid].name)} · ${say(lang, PERSONAS[pid].role)}`}
                  >
                    <PersonaAvatar id={pid} size={38} />
                  </div>
                ))}
              </div>
              <div className="demo-step-counter">
                {L('BƯỚC', 'STEP')} {stepIdx + 1}/{scenario.steps.length}
              </div>
            </div>

            {/* 6-step segmented bar */}
            <div className="demo-step-bars" role="tablist">
              {scenario.steps.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === stepIdx}
                  className={`demo-step-seg ${idx < stepIdx ? 'done' : idx === stepIdx ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playStep();
                    setStepIdx(idx);
                    setAutoPlay(false);
                  }}
                >
                  <span className="demo-step-seg-line" />
                  <span className="demo-step-seg-label">{say(lang, st.shortLabel)}</span>
                </button>
              ))}
            </div>

            {/* Active Speaker + Headline + Plain-language explanation */}
            <div className="demo-speaker-box" key={`speaker-${stepIdx}`}>
              <PersonaAvatar id={step.speaker} size={46} />
              <div>
                <div className="demo-speaker-meta">
                  {say(lang, speakerInfo.name)} · {say(lang, speakerInfo.role)}
                </div>
                <h2 className="demo-step-headline">{say(lang, step.headline)}</h2>
                <p className="demo-step-body">{say(lang, step.body)}</p>
              </div>
            </div>

            {/* Structured Telemetry Card (2x3 grid just like Innate's API payload panel) */}
            <div className="demo-telemetry-box" key={`telemetry-${stepIdx}`}>
              <div className="demo-telemetry-head">
                <span>{say(lang, step.cardTitle)}</span>
                <span className="demo-telemetry-tag">{say(lang, step.tag)}</span>
              </div>
              <div className="demo-telemetry-grid">
                {step.metrics.map((m) => (
                  <div key={say('vi', m.label)} className="demo-telemetry-tile">
                    <div className="demo-telemetry-label">{say(lang, m.label)}</div>
                    <div className="demo-telemetry-val">{say(lang, m.value)}</div>
                  </div>
                ))}
              </div>
              <div className="demo-telemetry-foot">{say(lang, step.cardFootnote)}</div>
            </div>

            {/* Bottom Controls Bar */}
            <div className="demo-story-controls">
              <button
                type="button"
                className="btn-demo-pill"
                onClick={() => {
                  soundEngine.playStep();
                  setPhase('intro');
                }}
              >
                {lang === 'vi' ? 'Thoát tình huống' : 'Exit scenario'}
              </button>

              <div className="demo-story-controls-right">
                <button
                  type="button"
                  className={`btn-demo-pill ${soundEnabled ? 'is-on' : ''}`}
                  onClick={onToggleSound}
                >
                  {soundEnabled
                    ? (lang === 'vi' ? '🔊 Âm thanh' : '🔊 Sound')
                    : (lang === 'vi' ? '🔇 Bật âm thanh' : '🔇 Sound off')}
                </button>
                <button
                  type="button"
                  className="btn-demo-pill"
                  disabled={stepIdx === 0}
                  onClick={() => {
                    soundEngine.playStep();
                    setAutoPlay(false);
                    setStepIdx((i) => Math.max(0, i - 1));
                  }}
                >
                  {lang === 'vi' ? 'Lùi' : 'Back'}
                </button>
                <button
                  type="button"
                  className="btn-demo-emerald sm"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playStep();
                    if (stepIdx >= scenario.steps.length - 1 && !autoPlay) {
                      setStepIdx(0);
                      setAutoPlay(true);
                    } else {
                      setAutoPlay((a) => !a);
                    }
                  }}
                >
                  {autoPlay
                    ? (lang === 'vi' ? 'Tạm dừng' : 'Pause')
                    : stepIdx >= scenario.steps.length - 1
                      ? (lang === 'vi' ? 'Xem lại' : 'Replay')
                      : (lang === 'vi' ? 'Tự động' : 'Auto')}
                </button>
                <button
                  type="button"
                  className="btn-demo-pill"
                  disabled={stepIdx >= scenario.steps.length - 1}
                  onClick={() => {
                    soundEngine.playStep();
                    setAutoPlay(false);
                    setStepIdx((i) => Math.min(scenario.steps.length - 1, i + 1));
                  }}
                >
                  {lang === 'vi' ? 'Tiếp' : 'Next'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
