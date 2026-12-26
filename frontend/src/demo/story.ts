import type { DirectionMode } from '../types/cutting';
import type { LocalText } from '../i18n/text';
import type { SceneId } from './Stage';

/** Everything the demos say. Write for someone who has never seen a cutting room. */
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
  fabric: { vi: 'Tấm vải', en: 'Fabric' },
  rule: { vi: 'Quy tắc xoay', en: 'Turning rule' },
  nest: { vi: 'Xếp lên vải', en: 'Arrange' },
  cut: { vi: 'Cắt vải', en: 'Cut' },
  shirts: { vi: 'Ra áo', en: 'Shirts' },
};

export const WHO: Record<SceneId, LocalText> = {
  order: { vi: 'Khách đặt hàng', en: 'The customer' },
  fabric: { vi: 'Kho vải', en: 'The fabric store' },
  rule: { vi: 'Người lập kế hoạch', en: 'The planner' },
  nest: { vi: 'Phần mềm TesseraX', en: 'TesseraX software' },
  cut: { vi: 'Thợ cắt', en: 'The cutter' },
  shirts: { vi: 'Chuyền may', en: 'The sewing line' },
};

export const TERM: Record<SceneId, { word: LocalText; means: LocalText }> = {
  order: { word: { vi: 'Bộ', en: 'Set' }, means: { vi: 'đủ các mảnh vải để may một chiếc áo.', en: 'all the fabric pieces needed for one shirt.' } },
  fabric: { word: { vi: 'Khổ vải', en: 'Fabric width' }, means: { vi: 'bề ngang của cuộn vải. Bề ngang cố định, chỉ chiều dài là dùng nhiều hay ít.', en: 'how wide the roll is. The width is fixed; only the length used can change.' } },
  rule: { word: { vi: 'Chiều hướng', en: 'Direction' }, means: { vi: 'mảnh vải được giữ nguyên hay xoay ngược 180° khi đặt lên vải.', en: 'whether a piece is kept as is or turned 180° on the fabric.' } },
  nest: { word: { vi: 'Giác sơ đồ', en: 'Nesting' }, means: { vi: 'xếp các mảnh áo sát nhau trên vải. Bản xếp xong gọi là sơ đồ.', en: 'placing the pieces close together on the fabric. The finished layout is called a marker.' } },
  cut: { word: { vi: 'Lớp vải', en: 'Layers' }, means: { vi: 'các tấm vải trải chồng lên nhau để cắt cùng một lượt.', en: 'sheets of fabric stacked up and cut in one go.' } },
  shirts: { word: { vi: 'Hiệu suất vải', en: 'Fabric efficiency' }, means: { vi: 'phần trăm tấm vải thật sự trở thành áo. Phần còn lại là vải vụn.', en: 'the share of the fabric that ends up in shirts. The rest is scrap.' } },
};

const order: Beat = {
  title: { vi: 'Khách đặt 30 chiếc áo thun', en: 'A customer orders 30 T-shirts' },
  body: {
    vi: 'Mỗi chiếc áo được may từ 4 mảnh vải: thân trước, thân sau và hai tay áo. Muốn có áo thì trước hết phải cắt được các mảnh này ra khỏi tấm vải.',
    en: 'Each shirt is sewn from 4 pieces of fabric: a front, a back and two sleeves. Before anyone can sew, those pieces have to be cut out of the cloth.',
  },
};
const cut = (extra: LocalText): Beat => ({
  title: { vi: 'Cắt một lần, được 10 lớp', en: 'One cut goes through 10 layers' },
  body: {
    vi: `Vải được trải chồng 10 lớp, bản xếp đặt lên trên. Dao đi một vòng quanh mỗi mảnh là có ngay 10 mảnh giống nhau. ${extra.vi}`,
    en: `The fabric is stacked 10 layers high with the layout on top. One trip of the knife around a piece gives 10 identical pieces. ${extra.en}`,
  },
});

export const STORIES: Story[] = [
  {
    mode: 'one_way_all',
    name: { vi: 'Tất cả 1 chiều', en: 'All one way' },
    fabric: { vi: 'Vải in hình cây', en: 'Tree-print fabric' },
    hook: { vi: 'Hình in có đầu có đuôi, nên không mảnh nào được xoay.', en: 'The print has a top and a bottom, so no piece may be turned.' },
    ruleShort: { vi: 'Không mảnh nào được xoay', en: 'No piece is turned' },
    beats: {
      order,
      fabric: {
        title: { vi: 'Vải lần này in hình cây', en: 'This fabric is printed with trees' },
        body: {
          vi: 'Trên cả cuộn vải, ngọn cây luôn quay về một phía. Khi may thành áo, cây phải mọc thẳng lên phía cổ áo.',
          en: 'Along the whole roll, the treetops point the same way. On the finished shirt, the trees must grow up towards the neck.',
        },
      },
      rule: {
        title: { vi: 'Xoay ngược mảnh vải là hỏng áo', en: 'Turn a piece and the shirt is ruined' },
        body: {
          vi: 'Bên trái giữ nguyên chiều nên cây đứng thẳng. Bên phải xoay thân áo 180° trước khi cắt, may xong thì cây lộn ngược. Vì vậy mọi mảnh của mọi áo phải cùng một chiều.',
          en: 'On the left the pieces keep their direction and the trees stand upright. On the right the body was turned 180° before cutting, so the trees end up upside down. Every piece of every shirt has to face the same way.',
        },
      },
      nest: {
        title: { vi: 'TesseraX xếp 12 mảnh, tất cả cùng chiều', en: 'TesseraX places 12 pieces, all facing one way' },
        body: {
          vi: 'Phần mềm tìm chỗ cho từng mảnh sao cho đoạn vải dùng đến càng ngắn càng tốt. Mũi tên chỉ về phía cổ áo: ở kiểu này, mọi mũi tên đều quay cùng một hướng.',
          en: 'The software finds a spot for each piece so that the length of fabric used is as short as possible. The arrow points to the neck of the shirt: here, every arrow faces the same way.',
        },
      },
      cut: cut({ vi: 'Hình cây trên mọi mảnh đều cùng chiều.', en: 'The trees face the same way on every piece.' }),
      shirts: {
        title: { vi: 'Đủ 30 áo, cây mọc thẳng', en: '30 shirts, every tree upright' },
        body: {
          vi: 'Số áo đúng bằng số khách đặt, không thừa không thiếu. Phần vải giữa các mảnh thành vải vụn, và đó là phần TesseraX cố giảm xuống thấp nhất.',
          en: 'The number of shirts matches the order exactly. The cloth between the pieces becomes scrap, and that is what TesseraX tries to keep as small as possible.',
        },
      },
    },
  },
  {
    mode: 'one_way_per_set',
    name: { vi: 'Mỗi bộ 1 chiều', en: 'One way per set' },
    fabric: { vi: 'Vải nhung', en: 'Velvet' },
    hook: { vi: 'Nhung đổi màu theo chiều lông, nên cả áo phải xoay cùng nhau.', en: 'Velvet changes shade with its nap, so a whole shirt turns together.' },
    ruleShort: { vi: 'Cả bộ xoay cùng nhau', en: 'A set turns as a whole' },
    beats: {
      order,
      fabric: {
        title: { vi: 'Vải lần này là nhung', en: 'This fabric is velvet' },
        body: {
          vi: 'Mặt nhung có lớp lông mịn nằm về một phía. Vuốt xuôi hay vuốt ngược, ánh sáng làm cùng tấm vải trông đậm hoặc nhạt hơn.',
          en: 'Velvet has soft fibres that lie in one direction. Seen from one end or the other, the same cloth looks darker or lighter.',
        },
      },
      rule: {
        title: { vi: 'Các mảnh trong một áo phải cùng chiều', en: 'Pieces of one shirt must face the same way' },
        body: {
          vi: 'Bên trái xoay cả bộ, chiếc áo vẫn đều màu. Bên phải chỉ xoay hai tay, may xong tay và thân lệch màu. Vậy được xoay, nhưng phải xoay nguyên một bộ.',
          en: 'On the left the whole set is turned and the shirt keeps one even colour. On the right only the sleeves are turned, so they no longer match the body. Turning is allowed, but only for a whole set.',
        },
      },
      nest: {
        title: { vi: 'TesseraX xoay nguyên bộ để lấp chỗ trống', en: 'TesseraX turns whole sets to fill the gaps' },
        body: {
          vi: 'Các mảnh mang cùng một số thuộc cùng một áo. Mũi tên đỏ là mảnh đã xoay 180°: mọi mảnh cùng số luôn quay cùng một hướng.',
          en: 'Pieces with the same number belong to the same shirt. A red arrow marks a piece turned 180°: pieces sharing a number always face the same way.',
        },
      },
      cut: cut({ vi: 'Mỗi áo vẫn giữ một chiều lông duy nhất.', en: 'Each shirt still has a single nap direction.' }),
      shirts: {
        title: { vi: 'Đủ 30 áo, mỗi áo một màu đều', en: '30 shirts, each one an even colour' },
        body: {
          vi: 'Áo cắt từ bộ đã xoay trông nhạt màu hơn các áo khác, nhưng trong từng chiếc áo thì tay và thân luôn khớp màu.',
          en: 'Shirts from the turned set look lighter than the others, but within each shirt the sleeves and body always match.',
        },
      },
    },
  },
  {
    mode: 'free_180',
    name: { vi: 'Tự do', en: 'Free' },
    fabric: { vi: 'Vải trơn', en: 'Plain fabric' },
    hook: { vi: 'Vải trơn nhìn chiều nào cũng vậy, mảnh nào cũng xoay được.', en: 'Plain cloth looks the same both ways, so any piece may be turned.' },
    ruleShort: { vi: 'Mảnh nào cũng xoay được', en: 'Any piece can turn' },
    beats: {
      order,
      fabric: {
        title: { vi: 'Vải lần này là vải trơn', en: 'This fabric is plain' },
        body: {
          vi: 'Không hình in, không lông vải. Quay đầu tấm vải lại thì trông vẫn y như cũ.',
          en: 'No print and no nap. Turn the cloth around and it looks exactly the same.',
        },
      },
      rule: {
        title: { vi: 'Xoay mảnh nào áo cũng như nhau', en: 'Turn any piece and the shirt looks the same' },
        body: {
          vi: 'Bên trái xoay hai tay áo, bên phải xoay thân áo. May xong, hai chiếc áo không khác gì nhau. Mỗi mảnh vì thế được chọn chiều riêng: giữ nguyên hoặc xoay 180°.',
          en: 'On the left the sleeves are turned, on the right the body is. Once sewn, nobody can tell them apart. So each piece picks its own direction: as is, or turned 180°.',
        },
      },
      nest: {
        title: { vi: 'TesseraX chọn chiều cho từng mảnh', en: 'TesseraX picks a direction for each piece' },
        body: {
          vi: 'Mảnh nào xoay lại mà khít hơn thì phần mềm xoay mảnh đó. Mũi tên đỏ là mảnh đã xoay 180°, và các mảnh cùng số có thể quay khác hướng nhau.',
          en: 'If a piece fits better the other way round, the software turns it. A red arrow marks a piece turned 180°, and pieces with the same number may face different ways.',
        },
      },
      cut: cut({ vi: 'Mảnh xoay hay không xoay đều cắt như nhau.', en: 'Turned or not, every piece is cut the same way.' }),
      shirts: {
        title: { vi: 'Đủ 30 áo, chiếc nào cũng như nhau', en: '30 shirts, all alike' },
        body: {
          vi: 'Các mảnh dù cắt theo chiều nào cũng ghép thành chiếc áo giống nhau. Xếp càng khít thì vải vụn càng ít.',
          en: 'Whichever way the pieces were cut, the shirts come out the same. The tighter the pieces fit, the less scrap is left.',
        },
      },
    },
  },
];
