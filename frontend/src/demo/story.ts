import type { DirectionMode } from '../types/cutting';
import type { LocalText } from '../i18n/text';
import type { SceneId } from './Stage';

/** Everything the demos say: clear, polished, professional garment-industry language. */
interface Beat { title: LocalText; body: LocalText }
export interface Story {
  mode: DirectionMode;
  name: LocalText;
  fabric: LocalText;
  hook: LocalText;
  ruleShort: LocalText;
  beats: Record<SceneId, Beat>;
}

export const STEP_LABEL: Record<SceneId, LocalText> = {
  order: { vi: 'Đơn hàng', en: 'Order' },
  fabric: { vi: 'Chất liệu vải', en: 'Fabric' },
  rule: { vi: 'Quy tắc chiều vải', en: 'Grain Rule' },
  nest: { vi: 'Giác sơ đồ', en: 'Nesting' },
  cut: { vi: 'Trải & Cắt vải', en: 'Spread & Cut' },
  shirts: { vi: 'Thành phẩm', en: 'Finished Shirts' },
};

export const WHO: Record<SceneId, LocalText> = {
  order: { vi: 'Phòng kinh doanh', en: 'Sales & Merchandising' },
  fabric: { vi: 'Kho nguyên liệu', en: 'Fabric Warehouse' },
  rule: { vi: 'Kỹ thuật rập', en: 'Pattern Engineering' },
  nest: { vi: 'Hệ thống TesseraX', en: 'TesseraX System' },
  cut: { vi: 'Tổ cắt xưởng may', en: 'Cutting Room Team' },
  shirts: { vi: 'Chuyền may hoàn thiện', en: 'Sewing Line' },
};

export const TERM: Record<SceneId, { word: LocalText; means: LocalText }> = {
  order: {
    word: { vi: 'Bộ rập', en: 'Garment Set' },
    means: { vi: 'Tập hợp đầy đủ các chi tiết vải cần thiết để may hoàn chỉnh một chiếc áo.', en: 'All fabric pieces required to sew one complete garment.' },
  },
  fabric: {
    word: { vi: 'Khổ vải', en: 'Fabric Width' },
    means: { vi: 'Bề ngang cố định của cây vải. Khi tối ưu, phần mềm rút ngắn chiều dài vải cần dùng.', en: 'The fixed width of the fabric roll; optimisation reduces the fabric length consumed.' },
  },
  rule: {
    word: { vi: 'Chiều canh vải', en: 'Fabric Direction' },
    means: { vi: 'Quy định mảnh rập phải giữ nguyên 0° hay được phép xoay 180° trên bàn cắt.', en: 'Whether pattern pieces must stay at 0° or may rotate 180° on the cutting table.' },
  },
  nest: {
    word: { vi: 'Giác sơ đồ', en: 'Marker Nesting' },
    means: { vi: 'Sắp xếp các chi tiết áo khít nhất có thể trên khổ vải để giảm tối đa vải hao hụt.', en: 'Arranging garment pieces tightly on the fabric width to minimise fabric waste.' },
  },
  cut: {
    word: { vi: 'Lớp trải vải', en: 'Fabric Layers' },
    means: { vi: 'Số tấm vải được trải chồng lên nhau trên bàn cắt để máy cắt cùng một lượt.', en: 'Sheets of fabric stacked together on the table so all layers are cut in a single pass.' },
  },
  shirts: {
    word: { vi: 'Hiệu suất sử dụng vải', en: 'Fabric Utilisation' },
    means: { vi: 'Tỷ lệ phần trăm diện tích vải tạo thành sản phẩm hoàn chỉnh; phần còn lại là vải thừa.', en: 'The percentage of total fabric area used for garments; the remainder is waste.' },
  },
};

const order: Beat = {
  title: { vi: 'Tiếp nhận đơn hàng 30 chiếc áo thun', en: 'Receiving an Order for 30 T-Shirts' },
  body: {
    vi: 'Mỗi chiếc áo gồm 4 chi tiết chính: thân trước, thân sau và hai tay áo. Trước khi đưa vào chuyền may, toàn bộ chi tiết cần được bố trí hợp lý và cắt chính xác trên cây vải.',
    en: 'Each shirt consists of 4 main pieces: a front, a back, and two sleeves. Before sewing begins, every piece must be laid out efficiently and cut accurately from the fabric roll.',
  },
};

const cut = (extra: LocalText): Beat => ({
  title: { vi: 'Trải 10 lớp vải và cắt một lượt duy nhất', en: 'Spreading 10 Layers and Cutting in One Pass' },
  body: {
    vi: `Tổ cắt trải chồng 10 lớp vải phẳng trên bàn cắt và đặt sơ đồ lên trên. Mỗi đường dao đi qua một chi tiết sẽ tạo ra đồng thời 10 mảnh đồng nhất. ${extra.vi}`,
    en: `The cutting team spreads 10 layers of fabric flat on the table with the marker on top. One pass of the blade around each piece produces 10 identical pieces at once. ${extra.en}`,
  },
});

export const STORIES: Story[] = [
  {
    mode: 'one_way_all',
    name: { vi: 'Tất cả 1 chiều', en: 'All One-Way' },
    fabric: { vi: 'Vải in họa tiết có hướng', en: 'Directional Print Fabric' },
    hook: { vi: 'Họa tiết có hướng cố định từ dưới lên trên nên mọi chi tiết phải giữ cùng một chiều.', en: 'Directional prints must face upright, so no piece may be rotated.' },
    ruleShort: { vi: 'Giữ nguyên 0° cho toàn bộ chi tiết', en: 'Keep all pieces at 0°' },
    beats: {
      order,
      fabric: {
        title: { vi: 'Chất liệu lần này là vải in họa tiết hình cây', en: 'This Order Uses Directional Tree-Print Fabric' },
        body: {
          vi: 'Trên suốt cuộn vải, ngọn cây luôn hướng về một phía cố định. Khi may hoàn chỉnh, mọi họa tiết trên thân và tay áo đều phải đứng thẳng hướng về phía cổ áo.',
          en: 'Along the entire fabric roll, the treetops point in one direction. On the finished garment, every printed tree must stand upright towards the collar.',
        },
      },
      rule: {
        title: { vi: 'Xoay ngược chi tiết sẽ làm lộn ngược họa tiết áo', en: 'Rotating a Piece Turns the Pattern Upside Down' },
        body: {
          vi: 'Bên trái giữ nguyên chiều 0° nên họa tiết đứng thẳng tự nhiên. Bên phải xoay thân áo 180° trước khi cắt khiến họa tiết bị lộn ngược. Do đó, mọi chi tiết của đơn hàng phải giữ cùng một chiều.',
          en: 'On the left, keeping pieces at 0° keeps the print upright. On the right, turning the body 180° causes the print to end up upside down. Every piece in the order must therefore face one way.',
        },
      },
      nest: {
        title: { vi: 'TesseraX sắp xếp 12 chi tiết đồng nhất một chiều', en: 'TesseraX Arranges All 12 Pieces Facing One Way' },
        body: {
          vi: 'Hệ thống tìm vị trí khít nhất cho từng chi tiết nhằm rút ngắn chiều dài bàn vải. Mũi tên trên mỗi mảnh chỉ về phía cổ áo — ở chế độ này, toàn bộ mũi tên đều hướng cùng một phía.',
          en: 'The system places each piece as tightly as possible to minimise fabric length. Arrows point towards the collar; in this mode, every arrow faces the same direction.',
        },
      },
      cut: cut({ vi: 'Họa tiết trên toàn bộ chi tiết sau khi cắt đều hướng thẳng lên trên.', en: 'The print remains upright across every cut piece.' }),
      shirts: {
        title: { vi: 'Hoàn thiện đủ 30 áo đúng hướng họa tiết', en: '30 Complete Shirts with Upright Prints' },
        body: {
          vi: 'Số lượng thành phẩm khớp chính xác 100% đơn đặt hàng, không thừa không thiếu. Phần vải trống giữa các chi tiết là vải hao hụt mà TesseraX luôn tối ưu xuống mức thấp nhất.',
          en: 'Finished output matches the order quantity 100% with zero shortage or overage. The space between pieces is scrap fabric that TesseraX works to minimise.',
        },
      },
    },
  },
  {
    mode: 'one_way_per_set',
    name: { vi: 'Mỗi bộ 1 chiều', en: 'One-Way per Set' },
    fabric: { vi: 'Vải nhung có ánh tuyết', en: 'Napped Velvet Fabric' },
    hook: { vi: 'Vải nhung đổi sắc độ theo chiều ánh sáng nên các chi tiết trong cùng một áo phải xoay cùng nhau.', en: 'Velvet shifts shade with its nap direction, so all pieces of one shirt must rotate together.' },
    ruleShort: { vi: 'Xoay đồng bộ nguyên bộ áo', en: 'Rotate whole garment sets together' },
    beats: {
      order,
      fabric: {
        title: { vi: 'Chất liệu lần này là vải nhung ánh tuyết', en: 'This Order Uses Napped Velvet Fabric' },
        body: {
          vi: 'Bề mặt vải nhung có lớp tuyết mịn nghiêng về một phía. Tùy theo góc chiếu sáng và chiều tuyết vải, cùng một tấm vải sẽ cho cảm giác sắc độ đậm hoặc nhạt khác nhau.',
          en: 'Velvet has fine surface fibres leaning in one direction. Depending on the nap direction and light angle, the exact same cloth appears lighter or darker.',
        },
      },
      rule: {
        title: { vi: 'Mọi chi tiết trong cùng một áo phải đồng chiều tuyết', en: 'Every Piece in One Shirt Must Share the Same Nap' },
        body: {
          vi: 'Bên trái xoay đồng bộ cả 4 chi tiết của chiếc áo nên màu sắc hài hòa tuyệt đối. Bên phải chỉ xoay riêng tay áo khiến tay và thân bị lệch màu. Vì vậy, được phép xoay 180° nhưng phải xoay nguyên bộ.',
          en: 'On the left, rotating the whole set keeps the garment shade completely uniform. On the right, rotating only the sleeves creates a visible shade mismatch with the body. Rotation is allowed only per complete set.',
        },
      },
      nest: {
        title: { vi: 'TesseraX xoay nguyên bộ để tận dụng khoảng trống', en: 'TesseraX Rotates Whole Sets to Fill Fabric Gaps' },
        body: {
          vi: 'Các chi tiết mang cùng số hiệu thuộc về cùng một chiếc áo. Mũi tên màu đỏ đánh dấu bộ đã xoay 180° — tất cả chi tiết cùng số hiệu luôn quay đồng nhất một hướng.',
          en: 'Pieces sharing a number belong to the same garment. Red arrows mark sets rotated 180°; every piece with the same number always points in the same direction.',
        },
      },
      cut: cut({ vi: 'Mỗi chiếc áo thành phẩm giữ nguyên một chiều tuyết vải đồng nhất.', en: 'Every cut garment maintains a single, uniform nap direction.' }),
      shirts: {
        title: { vi: 'Hoàn thiện đủ 30 áo đều màu chuẩn xuất khẩu', en: '30 Export-Grade Shirts with Uniform Shade' },
        body: {
          vi: 'Từng chiếc áo đều có thân và tay đồng sắc độ hoàn hảo, đồng thời tiết kiệm đáng kể mét vải so với việc khóa cứng một chiều toàn bộ sơ đồ.',
          en: 'Each shirt achieves a seamless colour match between body and sleeves while saving noticeably more fabric than locking every set to a single direction.',
        },
      },
    },
  },
  {
    mode: 'free_180',
    name: { vi: 'Tự do 180°', en: 'Free 180°' },
    fabric: { vi: 'Vải trơn một màu', en: 'Plain Solid Fabric' },
    hook: { vi: 'Vải trơn đồng nhất hai chiều nên từng chi tiết được xoay linh hoạt để tiết kiệm vải tối đa.', en: 'Plain fabric looks identical both ways, allowing every piece to rotate for maximum fabric savings.' },
    ruleShort: { vi: 'Xoay linh hoạt 0° hoặc 180° từng chi tiết', en: 'Flexible 0° or 180° per piece' },
    beats: {
      order,
      fabric: {
        title: { vi: 'Chất liệu lần này là vải trơn một màu', en: 'This Order Uses Plain Solid Fabric' },
        body: {
          vi: 'Vải không có họa tiết định hướng và không có chiều ánh tuyết. Khi xoay dọc 180° theo đúng canh sợi, bề mặt vải vẫn giữ nguyên màu sắc và kết cấu.',
          en: 'Plain cloth has neither a directional print nor a visible nap. Turning a piece 180° along the grain keeps its colour and texture completely unchanged.',
        },
      },
      rule: {
        title: { vi: 'Mỗi chi tiết đều có thể xoay 180° mà áo vẫn chuẩn đẹp', en: 'Any Piece Can Rotate 180° Without Changing the Garment' },
        body: {
          vi: 'Bên trái xoay hai tay áo, bên phải xoay phần thân áo — sau khi may hoàn thiện, hai chiếc áo hoàn toàn giống nhau. Vì thế mỗi chi tiết có thể tự chọn góc 0° hoặc 180° tối ưu nhất.',
          en: 'Whether the sleeves or the body are turned 180°, the finished shirts look completely identical. Each piece can therefore pick 0° or 180° independently.',
        },
      },
      nest: {
        title: { vi: 'TesseraX tự chọn góc xoay tối ưu cho từng mảnh rập', en: 'TesseraX Picks the Tightest Orientation per Piece' },
        body: {
          vi: 'Bất kỳ chi tiết nào xoay 180° giúp sơ đồ gọn hơn đều được phần mềm tự động bố trí. Mũi tên màu đỏ đánh dấu chi tiết đã xoay để kỹ thuật viên dễ dàng kiểm tra.',
          en: 'Whenever turning a piece 180° yields a tighter fit, the software automatically applies it. Red arrows clearly highlight rotated pieces for quick inspection.',
        },
      },
      cut: cut({ vi: 'Đường dao cắt gọn sát giữa các chi tiết, tối ưu tối đa diện tích vải.', en: 'The blade cuts cleanly between tightly nested pieces, maximising fabric yield.' }),
      shirts: {
        title: { vi: 'Hoàn thiện đủ 30 áo với lượng vải tiết kiệm nhất', en: '30 Complete Shirts with Maximum Fabric Savings' },
        body: {
          vi: 'Toàn bộ sản phẩm đạt chuẩn chất lượng đồng đều và đạt hiệu suất sử dụng vải cao nhất trong cả ba chế độ.',
          en: 'Every garment meets uniform quality standards while achieving the highest fabric utilisation across all three modes.',
        },
      },
    },
  },
];
