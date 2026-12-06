package app.retiro.habitos;

final class HabitIcons {
    private HabitIcons() {}

    static int drawable(String key) {
        if (key == null) return R.drawable.ic_habit_spark;
        switch (key) {
            case "water": return R.drawable.ic_habit_water;
            case "fitness": return R.drawable.ic_habit_fitness;
            case "book": return R.drawable.ic_habit_book;
            case "leaf": return R.drawable.ic_habit_leaf;
            case "sun": return R.drawable.ic_habit_sun;
            case "study": return R.drawable.ic_habit_study;
            case "utensils": return R.drawable.ic_habit_utensils;
            case "journal": return R.drawable.ic_habit_journal;
            case "moon": return R.drawable.ic_habit_moon;
            case "pause": return R.drawable.ic_habit_pause;
            case "music": return R.drawable.ic_habit_music;
            case "heart": return R.drawable.ic_habit_heart;
            case "coffee": return R.drawable.ic_habit_coffee;
            case "bike": return R.drawable.ic_habit_bike;
            case "code": return R.drawable.ic_habit_code;
            case "wallet": return R.drawable.ic_habit_wallet;
            case "home": return R.drawable.ic_habit_home;
            case "pen": return R.drawable.ic_habit_pen;
            case "mic": return R.drawable.ic_habit_mic;
            case "compass": return R.drawable.ic_habit_compass;
            case "shield": return R.drawable.ic_habit_shield;
            case "calendar": return R.drawable.ic_habit_calendar;
            case "meditate": return R.drawable.ic_habit_meditate;
            case "shoe": return R.drawable.ic_habit_shoe;
            case "swim": return R.drawable.ic_habit_swim;
            case "mountain": return R.drawable.ic_habit_mountain;
            case "ball": return R.drawable.ic_habit_ball;
            case "tennis": return R.drawable.ic_habit_tennis;
            case "stretch": return R.drawable.ic_habit_stretch;
            case "apple": return R.drawable.ic_habit_apple;
            case "carrot": return R.drawable.ic_habit_carrot;
            case "fish": return R.drawable.ic_habit_fish;
            case "pill": return R.drawable.ic_habit_pill;
            case "tooth": return R.drawable.ic_habit_tooth;
            case "bed": return R.drawable.ic_habit_bed;
            case "shower": return R.drawable.ic_habit_shower;
            case "brain": return R.drawable.ic_habit_brain;
            case "globe": return R.drawable.ic_habit_globe;
            case "laptop": return R.drawable.ic_habit_laptop;
            case "briefcase": return R.drawable.ic_habit_briefcase;
            case "target": return R.drawable.ic_habit_target;
            case "clock": return R.drawable.ic_habit_clock;
            case "headphones": return R.drawable.ic_habit_headphones;
            case "camera": return R.drawable.ic_habit_camera;
            case "brush": return R.drawable.ic_habit_brush;
            case "scissors": return R.drawable.ic_habit_scissors;
            case "plant": return R.drawable.ic_habit_plant;
            case "paw": return R.drawable.ic_habit_paw;
            case "broom": return R.drawable.ic_habit_broom;
            case "people": return R.drawable.ic_habit_people;
            case "phone": return R.drawable.ic_habit_phone;
            case "spark":
            default: return R.drawable.ic_habit_spark;
        }
    }
}
