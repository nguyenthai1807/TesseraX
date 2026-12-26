import React, { useEffect, useState } from 'react';
import type { DirectionMode, InputDataset, Lang, MarkerSummary, PlanConstraints } from '../types/cutting';
import { LiveNestingSimulator, type SimStage } from './LiveNestingSimulator';
import { soundEngine } from '../services/soundEngine';

type PersonaId = 'director' | 'cad' | 'cutter' | 'engine';

interface DemoStep {
  shortLabel: string;
  speaker: PersonaId;
  headline: string;
  body: string;
  simStage: SimStage;
  tag: string;
  cardTitle: string;
  cardFootnote: string;
  metrics: { label: string; value: string }[];
}

interface DemoScenario {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  sampleId: string;
  directionMode: DirectionMode;
  steps: DemoStep[];
}

const PERSONAS: Record<PersonaId, { name: string; role: string }> = {
  director: { name: 'Nguyễn Minh Quân', role: 'Giám đốc sản xuất' },
  cad: { name: 'Trần Thảo Vy', role: 'Kỹ sư giác sơ đồ CAD' },
  cutter: { name: 'Lê Hoàng Nam', role: 'Tổ trưởng phòng cắt' },
  engine: { name: 'TesseraX Engine v6.0', role: 'Hệ thống tự động hóa' },
};

const SCENARIOS: DemoScenario[] = [
  {
    id: 'ppj-810',
    badge: 'TRƯỜNG HỢP 1 · ĐƠN HÀNG ĐA CỠ',
    title: 'Trường hợp 1 · Xưởng may tối ưu 810 áo sơ mi đa cỡ',
    subtitle:
      'Đơn hàng gồm 4 cỡ S, M, L, XL trên khổ vải 1.500 mm. Xem quy trình từ lúc nhận file rập JSON đến khi máy cắt CNC hạ dao — hoàn toàn trực quan cho nhà quản lý không cần biết lập trình.',
    sampleId: '228',
    directionMode: 'free_180',
    steps: [
      {
        shortLabel: 'Nhận đơn',
        speaker: 'director',
        headline: 'Tiếp nhận đơn hàng 810 sản phẩm đa cỡ',
        body: 'Phòng kế hoạch nhận đơn 245 cỡ S, 245 cỡ M, 190 cỡ L và 130 cỡ XL. Nếu giác rời từng cỡ thủ công, hiệu suất chỉ đạt khoảng 73–75%, gây lãng phí hàng trăm mét vải.',
        simStage: 'scan',
        tag: 'ORDER INPUT',
        cardTitle: 'THÔNG TIN ĐƠN HÀNG ĐẦU VÀO',
        cardFootnote: 'Khổ vải W cố định 1.500 mm · Toàn bộ số lượng phải khớp chính xác 100%, không thừa không thiếu.',
        metrics: [
          { label: 'Mã dữ liệu', value: '228.json' },
          { label: 'Tổng đơn hàng', value: '810 sp' },
          { label: 'Phân bổ cỡ', value: 'S 245 · M 245 · L 190 · XL 130' },
          { label: 'Khổ vải cố định', value: '1.500 mm' },
          { label: 'Chi tiết / bộ', value: '22 chi tiết' },
          { label: 'Mục tiêu xưởng', value: '≥ 81% hiệu suất' },
        ],
      },
      {
        shortLabel: 'Quét rập',
        speaker: 'cad',
        headline: 'Quét laser biên dạng đa giác & điểm gốc vertices[0]',
        body: 'Hệ thống đọc chính xác tọa độ từng đường cong cổ áo, tay áo, thân áo từ file JSON. Mỗi chi tiết được đánh dấu chấm đỏ tại đỉnh gốc vertices[0] để bảo đảm không bị lật ngược mặt vải.',
        simStage: 'scan',
        tag: 'GEOMETRY SCAN',
        cardTitle: 'DỮ LIỆU QUÉT RẬP TỰ ĐỘNG',
        cardFootnote: 'Mọi đa giác lõm phức tạp đều được giữ nguyên hình dạng tuyệt đối, sai số cho phép ≤ 0,01 mm.',
        metrics: [
          { label: 'Chống lật gương', value: 'Bật tuyệt đối' },
          { label: 'Đỉnh gốc đỏ', value: 'vertices[0]' },
          { label: 'Phân rã đề xuất', value: '3 sơ đồ / 4 bàn trải' },
          { label: 'Số lớp tối đa', value: '100 lớp / bàn' },
          { label: 'Chiều dài bàn', value: '≤ 13,1 m' },
          { label: 'Chế độ hướng', value: 'Tự do 0° / 180°' },
        ],
      },
      {
        shortLabel: 'Xoay & Xếp',
        speaker: 'engine',
        headline: 'Thử xoay 0°/180° & lồng ghép chi tiết bằng BitPocket',
        body: 'Thay vì xếp tuần tự thô sơ, động cơ BE v6.0 (InnerBit + SDF Sparrow) liên tục thử đảo chiều 180° các chi tiết nhỏ như cổ áo, măng-séc để chèn kín các khoảng trống tự nhiên quanh thân áo.',
        simStage: 'nest',
        tag: 'SPARROW V6.0',
        cardTitle: 'HOẠT ĐỘNG ĐỘNG CƠ GIÁC SƠ ĐỒ',
        cardFootnote: 'Góc xoay chỉ giới hạn 0° và 180° đúng canh sợi dệt dọc — tuyệt đối không xoay chéo làm biến dạng áo.',
        metrics: [
          { label: 'Thuật toán lõi', value: 'InnerBit + SDF' },
          { label: 'Góc xoay hợp lệ', value: '0° hoặc 180°' },
          { label: 'Khớp khe hẹp', value: 'BitPocket Teleport' },
          { label: 'Ghép cặp đối xứng', value: 'Chevron Pairs' },
          { label: 'Khe hở an toàn', value: '0,004 mm' },
          { label: 'Tốc độ xử lý', value: 'Đa luồng C++' },
        ],
      },
      {
        shortLabel: 'So sánh PA',
        speaker: 'cad',
        headline: 'Tự động tạo ≥ 3 phương án để chọn phương án ít vải nhất',
        body: 'Phần mềm không ép 1 kết quả duy nhất mà xuất đồng thời nhiều phương án (2 sơ đồ ít bàn trải, 3 sơ đồ hiệu suất cao nhất, bàn cắt ngắn) kèm bảng 8 chỉ tiêu để xưởng chọn theo thực tế chuyền may.',
        simStage: 'nest',
        tag: 'MULTI-PLAN',
        cardTitle: 'SO SÁNH PHƯƠNG ÁN CẮT TỐI ƯU',
        cardFootnote: 'Phương án BE v6.0 đạt 81,56% hiệu suất tổng, tiết kiệm hơn 70 m vải so với giác đơn cỡ truyền thống.',
        metrics: [
          { label: 'PA tối ưu nhất', value: '81,56% hiệu suất' },
          { label: 'Tổng vải tiêu hao', value: '735,17 m' },
          { label: 'Định mức TB', value: '0,908 m / áo' },
          { label: 'Số sơ đồ cần vẽ', value: '3 sơ đồ' },
          { label: 'Số bàn trải vải', value: '4 bàn trải' },
          { label: 'Sai lệch đơn hàng', value: '0 sản phẩm' },
        ],
      },
      {
        shortLabel: 'Cắt CNC',
        speaker: 'cutter',
        headline: 'Xuất sơ đồ xuống bàn trải & đầu dao CNC tự động cắt',
        body: 'Sau khi duyệt sơ đồ, tổ cắt trải đúng số lớp theo phiếu bàn trải. Đầu dao máy cắt CNC chạy theo đúng đường bao chuẩn từ gốc x = 0 mà không lo phạm vào chi tiết liền kề.',
        simStage: 'cut',
        tag: 'CNC CUTTER',
        cardTitle: 'THÔNG SỐ VẬN HÀNH BÀN CẮT',
        cardFootnote: 'Chiều dài sơ đồ luôn tính từ gốc x = 0 đến điểm xa nhất bên phải, đồng bộ 100% với thước đo tại xưởng.',
        metrics: [
          { label: 'Điểm gốc bàn', value: 'x = 0,000 mm' },
          { label: 'Biên khổ vải', value: '0 ≤ y ≤ 1.500 mm' },
          { label: 'Lớp trải bàn 1', value: '100 + 20 lớp' },
          { label: 'Tệp bàn giao', value: 'JSON + SVG + In PDF' },
          { label: 'Chồng lấn dao', value: '0 cặp (Tuyệt đối)' },
          { label: 'Trạng thái máy', value: 'Sẵn sàng hạ dao' },
        ],
      },
      {
        shortLabel: 'Kiểm định',
        speaker: 'engine',
        headline: 'Kiểm định độc lập 0,01 mm — Đạt chuẩn bàn giao sản xuất',
        body: 'Bộ kiểm định hình học độc lập rà soát lại toàn bộ tọa độ: 0 lỗi chồng lấn, 0 lỗi tràn biên, 0 lỗi lật gương, đủ 100% chi tiết từng bộ S·M·L·XL. Sẵn sàng tải file JSON kết quả.',
        simStage: 'verify',
        tag: 'VERIFIED PASS',
        cardTitle: 'BIÊN BẢN KIỂM ĐỊNH CHẤT LƯỢNG',
        cardFootnote: 'Bạn có thể nhấn "Mở thật trong Studio" để tự tay kéo di chuyển chi tiết, khóa mảnh và tải file JSON thật.',
        metrics: [
          { label: 'Trạng thái', value: '✓ HỢP LỆ 100%' },
          { label: 'Chồng lấn', value: '0 lỗi' },
          { label: 'Tràn biên vải', value: '0 lỗi' },
          { label: 'Lật gương / sai góc', value: '0 lỗi' },
          { label: 'Đủ số lượng đơn', value: '810 / 810 sp' },
          { label: 'Độ chính xác', value: '± 0,01 mm' },
        ],
      },
    ],
  },
  {
    id: 'ppj-oneway',
    badge: 'TRƯỜNG HỢP 2 · VẢI KẺ SỌC / 1 CHIỀU',
    title: 'Trường hợp 2 · Vải tuyết / họa tiết bắt buộc giác 1 chiều',
    subtitle:
      'Với vải nhung, denim wash hoặc vải có hoa văn hướng lên trên, xoay ngược 180° sẽ làm áo bị lệch màu ánh sáng. Xem TesseraX kiểm soát nghiêm ngặt chế độ ALL_ONE_WAY.',
    sampleId: 'PPJ-QJM-002-100CT',
    directionMode: 'one_way_all',
    steps: [
      {
        shortLabel: 'Yêu cầu vải',
        speaker: 'director',
        headline: 'Đơn hàng 965 sản phẩm PPJ trên chất liệu có hướng tuyết vải',
        body: 'Khách hàng xuất khẩu yêu cầu mọi chi tiết thân trước, thân sau và tay áo phải cùng chiều canh sợi 0° để khi lên ánh đèn cửa hàng không bị lệch sắc độ.',
        simStage: 'scan',
        tag: 'PPJ ORDER',
        cardTitle: 'YÊU CẦU KỸ THUẬT CHẤT LIỆU',
        cardFootnote: 'Mã hàng PPJ-QJM-002-100CT gồm 965 sản phẩm đa cỡ khổ vải 1.500 mm.',
        metrics: [
          { label: 'Mã hàng PPJ', value: 'PPJ-QJM-002-100CT' },
          { label: 'Tổng đơn hàng', value: '965 sản phẩm' },
          { label: 'Khổ vải W', value: '1.500 mm' },
          { label: 'Chế độ khóa', value: 'Tất cả 1 chiều (0°)' },
          { label: 'Cấm xoay 180°', value: 'Kích hoạt' },
          { label: 'Tiêu chuẩn', value: 'Xuất khẩu ESG' },
        ],
      },
      {
        shortLabel: 'Khóa hướng',
        speaker: 'cad',
        headline: 'Kích hoạt chế độ "Tất cả 1 chiều" chỉ với 1 chạm',
        body: 'Kỹ sư rập chọn chế độ ALL_ONE_WAY. Toàn bộ các chi tiết giữ nguyên góc 0° gốc — nút xoay 180° trên CAD cũng tự động khóa để tránh thao tác nhầm.',
        simStage: 'scan',
        tag: 'ONE-WAY LOCK',
        cardTitle: 'THIẾT LẬP RÀNG BUỘC CHIỀU HƯỚNG',
        cardFootnote: 'Ngoài ALL_ONE_WAY, TesseraX còn hỗ trợ "Mỗi bộ 1 chiều" (SET_ONE_WAY) cho phép nguyên bộ xoay cùng nhau.',
        metrics: [
          { label: 'Góc cho phép', value: 'Chỉ 0°' },
          { label: 'Bảo vệ thao tác', value: 'Khóa nút 180°' },
          { label: 'Cảnh báo sai hướng', value: 'Kiểm tra tự động' },
          { label: 'Chống lật gương', value: 'Tuyệt đối' },
          { label: 'Số phương án', value: '≥ 3 phương án' },
          { label: 'Hiệu suất v6.0', value: '84,31% (Free)' },
        ],
      },
      {
        shortLabel: 'Giác 1 chiều',
        speaker: 'engine',
        headline: 'Sắp xếp khít tuyệt đối mà không cần đảo chiều rập',
        body: 'Dù không được xoay 180°, động cơ vẫn khai thác tối đa đường cong tự nhiên giữa các cỡ S–XL để lồng chi tiết nhỏ vào khe hở của chi tiết lớn.',
        simStage: 'nest',
        tag: 'NESTING 0°',
        cardTitle: 'TIẾN TRÌNH GIÁC SƠ ĐỒ 1 CHIỀU',
        cardFootnote: 'Mọi mảnh đều giữ đúng hướng chấm đỏ vertices[0] đồng nhất toàn bàn vải.',
        metrics: [
          { label: 'Góc thực tế', value: '100% ở 0°' },
          { label: 'Số mảnh sai hướng', value: '0 mảnh' },
          { label: 'Khớp khe hẹp', value: 'Bottom-Left + SDF' },
          { label: 'Khe hở nhỏ nhất', value: '≥ 0,004 mm' },
          { label: 'Trải vải tối ưu', value: '3 bàn trải chính' },
          { label: 'Cân bằng khổ', value: 'Sát biên 1.500 mm' },
        ],
      },
      {
        shortLabel: 'Cắt chuẩn',
        speaker: 'cutter',
        headline: 'Hạ dao cắt CNC — đồng bộ sắc độ vải 100%',
        body: 'Mọi chi tiết sau khi cắt ra đều thẳng tắp theo đúng một chiều ánh tuyết vải, loại bỏ hoàn toàn hàng lỗi lệch màu phải may lại.',
        simStage: 'cut',
        tag: 'ZERO DEFECT',
        cardTitle: 'KIỂM SOÁT CHẤT LƯỢNG PHÒNG CẮT',
        cardFootnote: 'Giảm tỷ lệ phế phẩm do cắt ngược chiều xuống 0%.',
        metrics: [
          { label: 'Lỗi ngược tuyết vải', value: '0 sản phẩm' },
          { label: 'Chồng lấn đường cắt', value: '0 lỗi' },
          { label: 'Độ khớp rập', value: '100% đúng cỡ' },
          { label: 'Bàn cắt chuẩn', value: 'x = 0 → L_max' },
          { label: 'Xuất file CAD', value: 'SVG + JSON' },
          { label: 'Báo cáo in', value: 'Sẵn sàng in A4' },
        ],
      },
      {
        shortLabel: 'Kiểm định',
        speaker: 'engine',
        headline: 'Xác thực 0 lỗi hướng & 0 lỗi hình học',
        body: 'Bộ kiểm định xác nhận từng chi tiết trên mọi sơ đồ đều đạt 0° tuyệt đối và khớp đủ 965 sản phẩm của đơn hàng PPJ.',
        simStage: 'verify',
        tag: 'PASS 0.01MM',
        cardTitle: 'KẾT QUẢ KIỂM ĐỊNH ĐỘC LẬP',
        cardFootnote: 'Sẵn sàng mở ngay mã hàng PPJ-QJM-002-100CT.json trong Studio để trải nghiệm trực tiếp.',
        metrics: [
          { label: 'Kiểm tra hướng', value: '✓ ĐẠT 100%' },
          { label: 'Kiểm tra số lượng', value: '965 / 965 sp' },
          { label: 'Chồng lấn', value: '0 lỗi' },
          { label: 'Tràn biên W', value: '0 lỗi' },
          { label: 'Dung sai', value: '0,01 mm' },
          { label: 'Bàn giao', value: 'Hợp lệ' },
        ],
      },
      {
        shortLabel: 'Hoàn tất',
        speaker: 'director',
        headline: 'Sẵn sàng chuyển xuống chuyền may xuất khẩu',
        body: 'Ban lãnh đạo nắm ngay tổng mét vải cần xuất kho và định mức từng cỡ chỉ trong vài giây thay vì chờ hàng giờ vẽ sơ đồ thủ công.',
        simStage: 'verify',
        tag: 'READY',
        cardTitle: 'HIỆU QUẢ DOANH NGHIỆP',
        cardFootnote: 'Nhấn "Mở thật trong Studio" để chạy thực tế với chính file PPJ-QJM-002-100CT.json.',
        metrics: [
          { label: 'Thời gian lập KH', value: 'Vài giây' },
          { label: 'Minh bạch định mức', value: '8 chỉ tiêu' },
          { label: 'Lưu trữ chuẩn', value: 'JSON chuẩn hóa' },
          { label: 'Hỗ trợ AI Tessy', value: 'Trực tuyến 24/7' },
          { label: 'Đa nền tảng', value: 'Web & Desktop' },
          { label: 'Bảo mật rập', value: 'Cô lập hoàn toàn' },
        ],
      },
    ],
  },
  {
    id: 'human-in-loop',
    badge: 'TRƯỜNG HỢP 3 · KỸ SƯ KHÓA & GIÁC LẠI',
    title: 'Trường hợp 3 · Kỹ sư rập chỉnh tay, khóa chi tiết & giác lại',
    subtitle:
      'Máy móc tối ưu toán học, nhưng kỹ sư rập mới hiểu lỗi biên vải thực tế. Xem cách kỹ sư kéo giữ vị trí một chi tiết quan trọng rồi để TesseraX tự giác lại toàn bộ phần còn lại.',
    sampleId: 'dev3-105-pcs',
    directionMode: 'free_180',
    steps: [
      {
        shortLabel: 'Nạp sơ đồ',
        speaker: 'cad',
        headline: 'Mở đơn hàng 105 sản phẩm trên bàn cắt nhanh (dev3-105-pcs)',
        body: 'Đơn hàng 105 sản phẩm cỡ M với hiệu suất BE v6.0 đạt kỷ lục 95,15% — gần sát giới hạn vật lý của mảnh vải.',
        simStage: 'scan',
        tag: '95.15% RECORD',
        cardTitle: 'THÔNG SỐ BỘ DỮ LIỆU DEV3-105',
        cardFootnote: 'Đơn hàng tinh gọn, lý tưởng để trình diễn thao tác chỉnh tay CAD & khóa vị trí tức thì.',
        metrics: [
          { label: 'Mã dữ liệu', value: 'dev3-105-pcs.json' },
          { label: 'Số lượng', value: '105 sp (Cỡ M)' },
          { label: 'Hiệu suất v6.0', value: '95,15%' },
          { label: 'Tổng vải dùng', value: '39,41 m' },
          { label: 'Vải thừa', value: 'Chỉ 1,91 m' },
          { label: 'Số sơ đồ', value: '1 sơ đồ duy nhất' },
        ],
      },
      {
        shortLabel: 'Khóa mảnh',
        speaker: 'cad',
        headline: 'Kỹ sư kéo chi tiết tránh lỗi vải & nhấn Khóa (Lock)',
        body: 'Trên bản vẽ CAD tương tác, kỹ sư chọn chi tiết cần cố định, kéo sang vị trí an toàn (có nam châm tự hút sát biên 20 mm) rồi nhấn biểu tượng Khóa. Chi tiết bị khóa sẽ hiển thị viền đứt nét nổi bật.',
        simStage: 'nest',
        tag: 'HUMAN-IN-LOOP',
        cardTitle: 'THAO TÁC CHỈNH TAY TRÊN CAD VIEWER',
        cardFootnote: 'Mọi chỉnh sửa đều có Undo (Ctrl+Z) và chế độ Dark Blueprint nhìn cực rõ trên máy chiếu.',
        metrics: [
          { label: 'Kéo thả mượt', value: '60fps + Snap 20mm' },
          { label: 'Khóa vị trí', value: 'Lock / Unlock' },
          { label: 'Hoàn tác nhanh', value: 'Ctrl + Z' },
          { label: 'Chế độ nhìn', value: 'Sáng / Blueprint' },
          { label: 'Phóng to bản vẽ', value: 'Minimap tự hiện' },
          { label: 'Lọc theo bộ', value: 'Isolate Set' },
        ],
      },
      {
        shortLabel: 'Giác phần còn lại',
        speaker: 'engine',
        headline: 'Gọi API /api/renest-locked — Giác lại phần chưa khóa',
        body: 'TesseraX giữ nguyên tuyệt đối tọa độ các chi tiết kỹ sư đã khóa (dung sai 0,02 mm), sau đó tự động sắp xếp lại toàn bộ các mảnh còn lại xung quanh sao cho gọn nhất.',
        simStage: 'nest',
        tag: 'RENEST LOCKED',
        cardTitle: 'KẾT HỢP NGƯỜI & THUẬT TOÁN',
        cardFootnote: 'Không bao giờ ghi đè quyết định của kỹ sư rập — thuật toán thích nghi quanh phần đã khóa.',
        metrics: [
          { label: 'API xử lý', value: 'POST /api/renest-locked' },
          { label: 'Giữ mảnh khóa', value: 'Cố định 100%' },
          { label: 'Tự xếp phần dư', value: 'Tối ưu chiều dài L' },
          { label: 'Chống va chạm', value: 'Tránh mảnh khóa' },
          { label: 'Cập nhật tức thì', value: '8 chỉ tiêu tự tính' },
          { label: 'Kiểm định lại', value: 'Tự động sau mỗi lần kéo' },
        ],
      },
      {
        shortLabel: 'Cắt thử',
        speaker: 'cutter',
        headline: 'Chạy mô phỏng đầu dao CNC kiểm tra đường cắt cuối',
        body: 'Trước khi gửi lệnh xuống máy cắt thật, tổ trưởng xem trước mô phỏng đầu dao chạy qua toàn bộ sơ đồ để chắc chắn không có điểm thắt cổ chai.',
        simStage: 'cut',
        tag: 'DRY RUN CNC',
        cardTitle: 'KIỂM TRA ĐƯỜNG DAO TRƯỚC KHI CẮT',
        cardFootnote: 'Tiết kiệm thời gian chạy thử trên máy cắt thật tại phân xưởng.',
        metrics: [
          { label: 'Độ chính xác', value: '0,01 mm' },
          { label: 'Khe hở thực tế', value: '0,0041 mm' },
          { label: 'Đường cắt gọn', value: 'Sát biên rập' },
          { label: 'Trạng thái', value: 'Không va chạm' },
          { label: 'Xuất SVG', value: '1 chạm tải ngay' },
          { label: 'Xuất JSON', value: 'Chuẩn {markers, placements}' },
        ],
      },
      {
        shortLabel: 'Kiểm định',
        speaker: 'engine',
        headline: 'Kiểm định 0 lỗi sau chỉnh tay — Sẵn sàng xuất xưởng',
        body: 'Mọi chỉnh sửa thủ công đều được kiểm tra lại toàn diện trước khi cho phép tải file kết quả chính thức.',
        simStage: 'verify',
        tag: 'VERIFIED',
        cardTitle: 'KẾT QUẢ KIỂM ĐỊNH SAU CHỈNH TAY',
        cardFootnote: 'Đạt chuẩn 8/8 tiêu chí sản xuất và xuất file JSON trực tiếp.',
        metrics: [
          { label: 'Tiêu chí đạt', value: '8 / 8 tiêu chuẩn' },
          { label: 'Chồng lấn', value: '0 lỗi' },
          { label: 'Tràn khổ vải', value: '0 lỗi' },
          { label: 'Đủ chi tiết', value: '100%' },
          { label: 'Định dạng JSON', value: 'Hợp lệ' },
          { label: 'Hiệu suất', value: '95,15%' },
        ],
      },
      {
        shortLabel: 'Trải nghiệm',
        speaker: 'director',
        headline: 'Thử tự tay kéo, khóa & cắt trên chính sơ đồ này!',
        body: 'Bấm "Mở thật trong Studio" để chuyển thẳng sang bản vẽ CAD và tự tay trải nghiệm kéo thả, xoay 180°, khóa chi tiết và xuất JSON.',
        simStage: 'verify',
        tag: 'TRY IT LIVE',
        cardTitle: 'SẴN SÀNG TRẢI NGHIỆM THẬT',
        cardFootnote: 'Ngoài 11 bộ vòng chung kết, bạn còn có thể mở bất kỳ bộ nào trong kho 1.000 bộ dữ liệu vòng loại!',
        metrics: [
          { label: 'Kho vòng chung kết', value: '11 bộ (84,43% TB)' },
          { label: 'Kho vòng loại', value: '1.000 bộ (000–999)' },
          { label: 'Upload JSON riêng', value: 'Hỗ trợ kéo thả' },
          { label: 'Âm thanh máy cắt', value: 'Đồng bộ Web Audio' },
          { label: 'Giao diện', value: 'Sáng & Tối (Dark)' },
          { label: 'Trợ lý Tessy', value: 'Giải đáp mọi lúc' },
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
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [phase, setPhase] = useState<'intro' | 'playing'>('intro');
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [demoDataset, setDemoDataset] = useState<InputDataset | null>(dataset);

  const scenario = SCENARIOS[scenarioIdx];
  const step = scenario.steps[stepIdx];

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
    if (phase !== 'playing' || !autoPlay) return;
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
  }, [phase, autoPlay, scenario.steps.length]);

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
    <section className="demo-showcase-wrap" aria-label="Trải nghiệm tình huống thực tế TesseraX">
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
            <span>{sc.title.replace(/^Trường hợp \d+ · /, '')}</span>
          </button>
        ))}
      </div>

      {phase === 'intro' ? (
        /* === INNATE-STYLE SCENARIO INTRO CARD === */
        <div className="demo-intro-card">
          <div className="demo-intro-top">
            <span className="demo-pill-badge">
              <span className="demo-pill-dot" />
              {scenario.badge}
            </span>
            <button
              type="button"
              className="demo-close-circle"
              onClick={onExitDemo}
              aria-label="Thoát chế độ Demo"
            >
              ×
            </button>
          </div>

          <h1 className="demo-intro-title">{scenario.title}</h1>
          <p className="demo-intro-sub">{scenario.subtitle}</p>

          <div className="demo-persona-grid">
            {(['director', 'cad', 'cutter', 'engine'] as PersonaId[]).map((pid) => (
              <div key={pid} className="demo-persona-item">
                <PersonaAvatar id={pid} size={46} />
                <div>
                  <div className="demo-persona-name">{PERSONAS[pid].name}</div>
                  <div className="demo-persona-role">{PERSONAS[pid].role}</div>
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
                <span className="demo-bezel-time">TesseraX Machine</span>
                <span className="demo-bezel-pill">{scenario.sampleId}.json</span>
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
                  stageHeadline={`${step.shortLabel} · ${step.tag}`}
                />
              ) : (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-2)' }}>
                  Đang nạp mô phỏng bàn cắt…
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
                    title={`${PERSONAS[pid].name} · ${PERSONAS[pid].role}`}
                  >
                    <PersonaAvatar id={pid} size={38} />
                  </div>
                ))}
              </div>
              <div className="demo-step-counter">
                BƯỚC {stepIdx + 1}/{scenario.steps.length}
              </div>
            </div>

            {/* 6-step segmented bar */}
            <div className="demo-step-bars" role="tablist">
              {scenario.steps.map((st, idx) => (
                <button
                  key={st.shortLabel}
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
                  <span className="demo-step-seg-label">{st.shortLabel}</span>
                </button>
              ))}
            </div>

            {/* Active Speaker + Headline + Plain-language explanation */}
            <div className="demo-speaker-box">
              <PersonaAvatar id={step.speaker} size={46} />
              <div>
                <div className="demo-speaker-meta">
                  {speakerInfo.name} · {speakerInfo.role}
                </div>
                <h2 className="demo-step-headline">{step.headline}</h2>
                <p className="demo-step-body">{step.body}</p>
              </div>
            </div>

            {/* Structured Telemetry Card (2x3 grid just like Innate's API payload panel) */}
            <div className="demo-telemetry-box">
              <div className="demo-telemetry-head">
                <span>{step.cardTitle}</span>
                <span className="demo-telemetry-tag">{step.tag}</span>
              </div>
              <div className="demo-telemetry-grid">
                {step.metrics.map((m) => (
                  <div key={m.label} className="demo-telemetry-tile">
                    <div className="demo-telemetry-label">{m.label}</div>
                    <div className="demo-telemetry-val">{m.value}</div>
                  </div>
                ))}
              </div>
              <div className="demo-telemetry-foot">{step.cardFootnote}</div>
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
